import { DomainError, type DomainErrorItem } from '@vet/contracts';
import type { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import type { PlacedOrder } from '../../orders/index.js';
import {
  isDue,
  isOpen,
  orderUnitPrice,
  type PaymentMethod,
  type Quote,
  type QuoteLine,
} from '../domain/quote.js';
import type { BuyerChecks } from './buyer-checks.js';
import type {
  OfferSource,
  OrderPlacer,
  OrganizationSource,
  PaymentOpener,
  ProductSource,
  QuotesRepository,
  StockHolds,
} from './ports.js';
import type { BuyerActor } from './quote-requests.js';
import { type QuoteSteps, withQuote } from './quote-steps.js';

export interface AcceptQuoteInput {
  /** The quote's version as read. */
  readonly version: number;
  readonly paymentMethod: PaymentMethod;
  /** Cancel the request's other quotes still waiting (the usual case: one store wins). */
  readonly closeOtherQuotes: boolean;
}

export interface AcceptedQuote {
  readonly quoteId: string;
  readonly requestId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly paymentMethod: PaymentMethod;
  readonly paymentId: string;
  /** Where to transfer an InstaPay order; null for cash on delivery. */
  readonly instapayAddress: string | null;
  readonly linesTotal: Money;
  readonly deliveryFee: Money;
  readonly totalDue: Money;
  readonly lineCount: number;
}

/**
 * The buyer's decision on a submitted quote. Accepting turns it into an order the way checkout does
 * (architecture doc, "Checkout": "An accepted quote becomes an order through the same canSell()
 * check, reservation, snapshot and events, so it also publishes OrderPlaced"), in one transaction:
 * Offers re-checks each line's offer for the request's governorate, Catalog each product, then
 * Orders places the order at the quoted prices (or the offer's own price for that many packs when
 * the store has since lowered it below the quote) with the quoted delivery fee, Offers holds the
 * stock and Payments opens the payment. Anything that changed answers 409
 * `quotes.quote_out_of_date` listing every line by `itemId`, and nothing is written. Run inside the
 * caller's idempotency key, so a retried request answers the first acceptance.
 */
export class QuoteAcceptance {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly steps: QuoteSteps,
    private readonly offers: OfferSource,
    private readonly stock: StockHolds,
    private readonly products: ProductSource,
    private readonly organizations: OrganizationSource,
    private readonly buyers: BuyerChecks,
    private readonly orders: OrderPlacer,
    private readonly payments: PaymentOpener,
    private readonly uow: UnitOfWork,
  ) {}

  async accept(
    actor: BuyerActor,
    quoteId: string,
    input: AcceptQuoteInput,
    now: Date = new Date(),
  ): Promise<AcceptedQuote> {
    await this.buyers.assertQuotesOn();
    return this.uow.run(async () => {
      const { request, quotes, quote } = await this.steps.lockFor(quoteId, ownedBy(actor));
      this.steps.expect(quote, input.version, ['submitted']);
      if (isDue(quote, request, now)) throw new DomainError('quotes.quote_expired');
      await this.buyers.assertVerified(actor.organizationId);
      const address = await this.organizations.address(actor.organizationId, request.addressId);
      if (address?.regionCode !== request.regionCode) {
        throw new DomainError('quotes.address_changed');
      }
      const lines = (await this.repo.linesOf([quote])).get(quote.id) ?? [];
      if (lines.length === 0 || quote.deliveryFee === null) {
        throw new Error(`Submitted quote ${quote.id} has no lines or no delivery fee`);
      }

      const checks = await this.offers.check(
        lines.map((line) => ({ offerId: line.offerId, quantity: line.quantity })),
        request.regionCode,
      );
      const productIds = [
        ...new Set(checks.map((check, at) => check.offer?.productId ?? lines[at]?.productId ?? '')),
      ];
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
      const issues: DomainErrorItem[] = [];
      const ready = lines.flatMap((line, at) => {
        const check = checks[at];
        const records = { itemId: line.requestItemId };
        const offer = check?.offer;
        if (check === undefined || offer?.sellerId !== quote.sellerId) {
          issues.push({ code: 'offers.offer_unavailable', records });
          return [];
        }
        for (const problem of check.problems) {
          // The store agreed to the quoted packs: an offer's minimum does not apply to them.
          if (problem.code === 'offers.below_min_quantity') continue;
          issues.push({
            code: problem.code,
            ...('params' in problem ? { params: problem.params } : {}),
            records,
          });
        }
        if (!onSale.has(offer.productId))
          issues.push({ code: 'quotes.product_unavailable', records });
        const current = check.unitPrice;
        return current === undefined ? [] : [{ line, check, offer, current }];
      });
      if (issues.length > 0) throw outOfDate(issues);

      const methods = await this.payments.methodsFor([quote.sellerId]);
      if (!(methods.get(quote.sellerId) ?? []).includes(input.paymentMethod)) {
        throw new DomainError(
          'quotes.payment_method_unavailable',
          { method: input.paymentMethod },
          [
            {
              pointer: '/paymentMethod',
              code: 'quotes.payment_method_unavailable',
              params: { method: input.paymentMethod },
            },
          ],
        );
      }

      const checkoutId = uuidv7(now.getTime());
      const placed = await this.orders.place(
        {
          checkoutId,
          organizationId: actor.organizationId,
          addressId: request.addressId,
          sellerId: quote.sellerId,
          paymentMethod: input.paymentMethod,
          deliveryFee: quote.deliveryFee,
          placedBy: actor.userId,
          lines: ready.map(({ line, check, offer, current }) => {
            const price = orderUnitPrice(line.unitPrice, current);
            return {
              offerId: offer.id,
              // A product merged since the quote: the offer moved to the product that stays.
              productId: offer.productId,
              quantity: line.quantity,
              listUnitPrice: offer.unitPrice,
              unitPrice: price.unitPrice,
              tierMinQuantity: price.quoteWins ? null : check.tierMinQuantity,
              unitCost: check.unitCost,
              leadTimeDays: offer.leadTimeDays,
              quoteId: quote.id,
            };
          }),
        },
        now,
      );
      await this.hold(placed, lines, now);
      const payment = await this.payments.open({
        orderId: placed.order.id,
        orderNumber: placed.order.number,
        checkoutId,
        organizationId: actor.organizationId,
        sellerId: placed.order.sellerId,
        sellerIsPlatform: placed.order.sellerIsPlatform,
        method: placed.order.paymentMethod,
        amount: placed.totals.totalDue,
      });

      const accepted = await this.steps.move(
        request,
        quote,
        { status: 'accepted', orderId: placed.order.id, closedAt: now, closedBy: actor.userId },
        'QuoteAccepted',
        {
          orderId: placed.order.id,
          orderNumber: placed.order.number,
          paymentMethod: placed.order.paymentMethod,
          totalDue: placed.totals.totalDue.toJSON(),
          lineCount: placed.lines.length,
        },
        now,
      );
      let latest = withQuote(quotes, accepted);
      if (input.closeOtherQuotes) {
        for (const other of latest.filter(isOpen)) {
          const cancelled = await this.steps.move(
            request,
            other,
            {
              status: 'cancelled',
              closedAt: now,
              closedBy: actor.userId,
              cancelledBecause: 'another_quote_accepted',
            },
            'QuoteCancelled',
            { cancelledBecause: 'another_quote_accepted' },
            now,
          );
          latest = withQuote(latest, cancelled);
        }
      }
      await this.steps.closeIfSettled(request, latest, now);
      return {
        quoteId: accepted.id,
        requestId: request.id,
        orderId: placed.order.id,
        orderNumber: placed.order.number,
        sellerId: placed.order.sellerId,
        sellerName: placed.order.sellerName,
        paymentMethod: placed.order.paymentMethod,
        paymentId: payment.id,
        instapayAddress: payment.instapayAddress,
        linesTotal: placed.totals.linesTotal,
        deliveryFee: placed.totals.deliveryFee,
        totalDue: placed.totals.totalDue,
        lineCount: placed.totals.lineCount,
      };
    });
  }

  /** The buyer turns a submitted quote down; the reason, if given, is for the store. */
  async reject(
    actor: BuyerActor,
    quoteId: string,
    input: { readonly version: number; readonly reason?: string | null | undefined },
    now: Date = new Date(),
  ): Promise<Quote> {
    return this.uow.run(async () => {
      const { request, quotes, quote } = await this.steps.lockFor(quoteId, ownedBy(actor));
      this.steps.expect(quote, input.version, ['submitted']);
      const reason = input.reason ?? null;
      const rejected = await this.steps.move(
        request,
        quote,
        { status: 'rejected', closedAt: now, closedBy: actor.userId, reason },
        'QuoteRejected',
        { reason },
        now,
      );
      await this.steps.closeIfSettled(request, withQuote(quotes, rejected), now);
      return rejected;
    });
  }

  /**
   * Holds the order's stock. Another order may have taken the packs since the re-check: Offers'
   * 409 `offers.insufficient_stock` becomes `quotes.quote_out_of_date`, naming the quote's items
   * with how many packs are left.
   */
  private async hold(placed: PlacedOrder, lines: readonly QuoteLine[], now: Date): Promise<void> {
    const items = placed.lines.map((line) => ({
      orderLineId: line.id,
      offerId: line.offerId,
      quantity: line.quantity,
    }));
    try {
      await this.stock.reserve({ orderId: placed.order.id, items }, now);
    } catch (error) {
      if (!(error instanceof DomainError) || error.code !== 'offers.insufficient_stock')
        throw error;
      const issues = error.errors.map((item): DomainErrorItem => {
        const index = Number(item.pointer?.split('/').at(-1));
        const offerId = items[index]?.offerId;
        const line = lines.find((candidate) => candidate.offerId === offerId);
        return {
          code: item.code,
          ...(item.params === undefined ? {} : { params: item.params }),
          ...(line === undefined ? {} : { records: { itemId: line.requestItemId } }),
        };
      });
      throw outOfDate(issues);
    }
  }
}

function ownedBy(actor: BuyerActor): (quote: Quote) => boolean {
  return (quote) => quote.organizationId === actor.organizationId;
}

function outOfDate(issues: readonly DomainErrorItem[]): DomainError {
  return new DomainError('quotes.quote_out_of_date', { count: issues.length }, issues);
}
