import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { languageOfText } from '@vet/i18n';
import { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  hasPiastres,
  isValidUntilAllowed,
  MAX_VALIDITY_DAYS,
  type Quote,
  totalsOf,
} from '../domain/quote.js';
import type { OfferSource, ProductSource, QuotesRepository, SwitchCheck } from './ports.js';
import { type QuoteSteps, withQuote } from './quote-steps.js';
import { survivorsOf } from './survivors.js';

/** A member of the store's team acting for it. */
export interface SellerActor {
  readonly sellerId: string;
  readonly userId: string;
}

export interface QuoteLineInput {
  /** The request's item the line prices. */
  readonly itemId: string;
  /** The store's own offer on the item's product. */
  readonly offerId: string;
  /** Packs quoted; the item's quantity when left out. */
  readonly quantity?: number | undefined;
  readonly unitPrice: Money;
}

export interface SubmitQuoteInput {
  /** The quote's version as read. */
  readonly version: number;
  readonly validUntil: Date;
  /** The store's fee to the request's governorate when left out. */
  readonly deliveryFee?: Money | null | undefined;
  readonly note?: string | null | undefined;
  /** At least one line; items left out are not quoted. */
  readonly lines: readonly QuoteLineInput[];
}

/**
 * The store's side of a quote (spec, "Seller features": "receive and answer requests for quote").
 * `submit` answers with a price per pack for the items the store sells, on its own offers (so an
 * order from the quote reserves their stock), a delivery fee and a time the prices hold; while the
 * buyer has not decided, the store may submit again with new prices (a new revision, the earlier
 * lines kept) or withdraw. `decline` says no to a request not answered yet.
 */
export class SellerQuotes {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly steps: QuoteSteps,
    private readonly offers: OfferSource,
    private readonly products: ProductSource,
    private readonly switches: SwitchCheck,
    private readonly uow: UnitOfWork,
  ) {}

  async submit(
    actor: SellerActor,
    quoteId: string,
    input: SubmitQuoteInput,
    now: Date = new Date(),
  ): Promise<Quote> {
    await this.switches.assertEnabled('quotes');
    return this.uow.run(async () => {
      const { request, quote } = await this.steps.lockFor(quoteId, ownedBy(actor));
      this.steps.expect(quote, input.version, ['requested', 'submitted']);
      this.steps.expectNotDue(quote, request, now);
      const problems: DomainErrorItem[] = [];
      if (!isValidUntilAllowed(input.validUntil, now)) {
        problems.push({
          pointer: '/validUntil',
          code: 'quotes.invalid_validity',
          params: { maxDays: MAX_VALIDITY_DAYS },
        });
      }
      const fee = input.deliveryFee ?? null;
      if (fee !== null && (fee.isNegative() || !hasPiastres(fee))) {
        problems.push({ pointer: '/deliveryFee', code: 'quotes.invalid_amount' });
      }

      const items = (await this.repo.itemsOf([request.id])).get(request.id) ?? [];
      const itemsById = new Map(items.map((item) => [item.id, item]));
      const priced = new Set<string>();
      const lines = input.lines.map((line, index) => {
        const item = itemsById.get(line.itemId);
        if (item === undefined) {
          problems.push({ pointer: pointer(index, 'itemId'), code: 'quotes.unknown_item' });
        } else if (priced.has(item.id)) {
          problems.push({ pointer: pointer(index, 'itemId'), code: 'quotes.duplicate_item' });
        } else {
          priced.add(item.id);
        }
        if (!line.unitPrice.gt(Money.zero()) || !hasPiastres(line.unitPrice)) {
          problems.push({ pointer: pointer(index, 'unitPrice'), code: 'quotes.invalid_amount' });
        }
        return { line, index, item, quantity: line.quantity ?? item?.quantity ?? 1 };
      });

      // Each line's offer: the store's own, on the item's product (or the product it was merged
      // into since, where the offer moved), selling to the governorate.
      const [checks, survivors] = await Promise.all([
        this.offers.check(
          lines.map(({ line, quantity }) => ({ offerId: line.offerId, quantity })),
          request.regionCode,
        ),
        survivorsOf(
          this.products,
          items.map((item) => item.productId),
        ),
      ]);
      const listPrices = new Map<number, Money>();
      lines.forEach(({ line, index, item }, at) => {
        const check = checks[at];
        if (item === undefined || check === undefined) return;
        const usable =
          check.offer?.sellerId === actor.sellerId &&
          check.offer.productId === (survivors.get(item.productId) ?? item.productId) &&
          check.unitPrice !== undefined &&
          !check.problems.some(
            (problem) =>
              problem.code === 'offers.offer_unavailable' ||
              problem.code === 'offers.not_delivered_here',
          );
        if (!usable) {
          problems.push({ pointer: pointer(index, 'offerId'), code: 'quotes.invalid_offer' });
          return;
        }
        if (line.unitPrice.gt(check.unitPrice)) {
          problems.push({
            pointer: pointer(index, 'unitPrice'),
            code: 'quotes.price_above_list',
            params: { listPrice: check.unitPrice.toJSON() },
          });
        }
        listPrices.set(index, check.unitPrice);
      });
      if (problems.length > 0) {
        throw new DomainError('common.validation_failed', { count: problems.length }, problems);
      }

      const deliveryFee = fee ?? checks.find((check) => check.zone !== null)?.zone?.fee;
      if (deliveryFee === undefined) {
        throw new Error(`Quote ${quote.id} passed the checks without a delivery zone`);
      }
      const revision = quote.revision + 1;
      // Every line named a known item (else a problem above); in the request's order.
      const known = lines
        .flatMap((entry) => (entry.item === undefined ? [] : [{ ...entry, item: entry.item }]))
        .sort((a, b) => a.item.position - b.item.position);
      const saved = await this.repo.insertLines(
        known.map(({ line, index, item, quantity }, at) => ({
          quoteId: quote.id,
          revision,
          requestItemId: item.id,
          position: at + 1,
          offerId: line.offerId,
          productId: item.productId,
          quantity,
          unitPrice: line.unitPrice,
          listUnitPrice: listPrices.get(index) ?? line.unitPrice,
        })),
      );
      const note = input.note ?? null;
      const totals = totalsOf({ deliveryFee }, saved);
      return this.steps.move(
        request,
        quote,
        {
          status: 'submitted',
          revision,
          validUntil: input.validUntil,
          deliveryFee,
          sellerNote: note,
          sellerNoteLanguage: note === null ? null : languageOfText(note),
          submittedAt: now,
          submittedBy: actor.userId,
        },
        'QuoteSubmitted',
        {
          lineCount: saved.length,
          linesTotal: totals?.linesTotal.toJSON() ?? '0',
          deliveryFee: deliveryFee.toJSON(),
          total: totals?.total.toJSON() ?? deliveryFee.toJSON(),
          validUntil: input.validUntil.toISOString(),
        },
        now,
      );
    });
  }

  /** The store will not quote: only before it answered. The reason, if given, is for the buyer. */
  async decline(
    actor: SellerActor,
    quoteId: string,
    input: { readonly version: number; readonly reason?: string | null | undefined },
    now: Date = new Date(),
  ): Promise<Quote> {
    return this.uow.run(async () => {
      const { request, quotes, quote } = await this.steps.lockFor(quoteId, ownedBy(actor));
      this.steps.expect(quote, input.version, ['requested']);
      this.steps.expectNotDue(quote, request, now);
      const reason = input.reason ?? null;
      const declined = await this.steps.move(
        request,
        quote,
        { status: 'declined', closedAt: now, closedBy: actor.userId, reason },
        'QuoteDeclined',
        { reason },
        now,
      );
      await this.steps.closeIfSettled(request, withQuote(quotes, declined), now);
      return declined;
    });
  }

  /** The store takes back prices it sent, while the buyer has not decided. */
  async withdraw(
    actor: SellerActor,
    quoteId: string,
    input: { readonly version: number },
    now: Date = new Date(),
  ): Promise<Quote> {
    return this.uow.run(async () => {
      const { request, quotes, quote } = await this.steps.lockFor(quoteId, ownedBy(actor));
      this.steps.expect(quote, input.version, ['submitted']);
      this.steps.expectNotDue(quote, request, now);
      const withdrawn = await this.steps.move(
        request,
        quote,
        { status: 'withdrawn', closedAt: now, closedBy: actor.userId },
        'QuoteWithdrawn',
        {},
        now,
      );
      await this.steps.closeIfSettled(request, withQuote(quotes, withdrawn), now);
      return withdrawn;
    });
  }
}

function ownedBy(actor: SellerActor): (quote: Quote) => boolean {
  return (quote) => quote.sellerId === actor.sellerId;
}

function pointer(index: number, field: string): string {
  return `/lines/${String(index)}/${field}`;
}
