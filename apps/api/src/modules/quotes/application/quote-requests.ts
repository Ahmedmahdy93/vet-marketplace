import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { languageOfText } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { answerByFrom, isOpen, type QuoteRequest } from '../domain/quote.js';
import type { BuyerChecks } from './buyer-checks.js';
import type { OfferSource, OrganizationSource, ProductSource, QuotesRepository } from './ports.js';
import { type QuoteSteps, withQuote } from './quote-steps.js';

/** A member acting for their organization. */
export interface BuyerActor {
  readonly organizationId: string;
  readonly userId: string;
}

export interface NewRequestInput {
  /** One of the organization's addresses: the stores price delivery to its governorate. */
  readonly addressId: string;
  readonly items: readonly { readonly productId: string; readonly quantity: number }[];
  /** The stores to ask, each once. */
  readonly sellerIds: readonly string[];
  readonly note?: string | null | undefined;
}

/**
 * A buyer's requests for quote (spec, "B2B features": "buyer asks one or more sellers for a price
 * on a large quantity"). `create` checks everything a store needs to answer (products the catalog
 * sells, one of the organization's addresses, stores with an offer on the products that delivers
 * there) and asks each store in one transaction: one `requested` quote per store and a
 * `quotes.QuoteRequested` for each. `cancel` closes the request: every quote still waiting is
 * cancelled and its store told.
 */
export class QuoteRequests {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly steps: QuoteSteps,
    private readonly offers: OfferSource,
    private readonly products: ProductSource,
    private readonly organizations: OrganizationSource,
    private readonly buyers: BuyerChecks,
    private readonly uow: UnitOfWork,
  ) {}

  async create(
    actor: BuyerActor,
    input: NewRequestInput,
    now: Date = new Date(),
  ): Promise<QuoteRequest> {
    await this.buyers.assertQuotesOn();
    return this.uow.run(async () => {
      await this.buyers.assertVerified(actor.organizationId);
      const problems: DomainErrorItem[] = [
        ...repeats(
          input.items.map((item) => item.productId),
          (index) => `/items/${String(index)}/productId`,
          'quotes.duplicate_item',
        ),
        ...repeats(
          input.sellerIds,
          (index) => `/sellerIds/${String(index)}`,
          'quotes.duplicate_seller',
        ),
      ];
      const address = await this.organizations.address(actor.organizationId, input.addressId);
      if (address === undefined)
        problems.push({ pointer: '/addressId', code: 'quotes.unknown_address' });

      const productIds = [...new Set(input.items.map((item) => item.productId))];
      const { products } = await this.products.list({
        ids: productIds,
        includeDeleted: true,
        limit: productIds.length,
      });
      const onSale = new Set(
        products
          .filter((product) => product.status === 'published' && product.deletedAt === null)
          .map((product) => product.id),
      );
      input.items.forEach((item, index) => {
        if (!onSale.has(item.productId)) {
          problems.push({
            pointer: `/items/${String(index)}/productId`,
            code: 'quotes.unknown_product',
          });
        }
      });

      // A store can answer when it sells one of the products to the address's governorate.
      const storeNames = new Map<string, string>();
      if (address !== undefined) {
        for (const offer of await this.offers.forProducts([...onSale], address.regionCode)) {
          storeNames.set(offer.seller.sellerId, offer.seller.name);
        }
        input.sellerIds.forEach((sellerId, index) => {
          if (!storeNames.has(sellerId)) {
            problems.push({
              pointer: `/sellerIds/${String(index)}`,
              code: 'quotes.seller_not_available',
            });
          }
        });
      }
      if (problems.length > 0 || address === undefined) {
        throw new DomainError('common.validation_failed', { count: problems.length }, problems);
      }

      const organization = await this.organizations.find(actor.organizationId);
      if (organization === undefined) throw new DomainError('common.not_found');
      const note = input.note ?? null;
      const { request, quotes } = await this.repo.insertRequest({
        organizationId: actor.organizationId,
        organizationName: organization.name,
        requestedBy: actor.userId,
        addressId: address.id,
        regionCode: address.regionCode,
        note,
        noteLanguage: note === null ? null : languageOfText(note),
        answerBy: answerByFrom(now),
        items: input.items,
        sellers: input.sellerIds.map((sellerId) => ({
          sellerId,
          sellerName: storeNames.get(sellerId) ?? '',
        })),
      });
      for (const quote of quotes) {
        await this.steps.publish(request, quote, 'QuoteRequested', {
          itemCount: input.items.length,
          answerBy: request.answerBy.toISOString(),
        });
      }
      return request;
    });
  }

  /**
   * The buyer closes the request: the quotes still waiting are cancelled (each store hears of it)
   * and the request closes. `version` is the request's as read: it grows with every step on its
   * quotes, so a store's answer the buyer has not seen yet answers 409 `common.version_conflict`.
   */
  async cancel(
    actor: BuyerActor,
    requestId: string,
    version: number,
    now: Date = new Date(),
  ): Promise<QuoteRequest> {
    return this.uow.run(async () => {
      const locked = await this.steps.lockRequest(requestId);
      if (locked?.request.organizationId !== actor.organizationId) {
        throw new DomainError('common.not_found');
      }
      const { request } = locked;
      if (request.version !== version) throw new DomainError('common.version_conflict');
      if (request.status !== 'open') throw new DomainError('quotes.request_not_open');
      let quotes = locked.quotes;
      for (const quote of locked.quotes.filter(isOpen)) {
        const cancelled = await this.steps.move(
          request,
          quote,
          {
            status: 'cancelled',
            closedAt: now,
            closedBy: actor.userId,
            cancelledBecause: 'request_cancelled',
          },
          'QuoteCancelled',
          { cancelledBecause: 'request_cancelled' },
          now,
        );
        quotes = withQuote(quotes, cancelled);
      }
      return this.steps.closeIfSettled(request, quotes, now);
    });
  }
}

/** An item for every value listed before at a smaller index. */
function repeats(
  values: readonly string[],
  pointer: (index: number) => string,
  code: 'quotes.duplicate_item' | 'quotes.duplicate_seller',
): DomainErrorItem[] {
  return values.flatMap((value, index) =>
    values.indexOf(value) === index ? [] : [{ pointer: pointer(index), code }],
  );
}
