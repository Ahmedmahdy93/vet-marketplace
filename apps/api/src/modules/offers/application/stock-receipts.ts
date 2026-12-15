import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { costOf, type StockReceipt, stockAfterReceipt } from '../domain/stock-receipt.js';
import type { OfferEvents, OfferState } from './offer-events.js';
import type {
  OffersRepository,
  SellerCopiesRepository,
  StockReceiptFilter,
  StockReceiptsRepository,
  StockRepository,
} from './ports.js';

export interface ReceiveStockInput {
  readonly offerId: string;
  readonly quantity: number;
  readonly unitCost: string;
  readonly reference: string | null;
  /** YYYY-MM-DD; null for today. */
  readonly receivedOn: string | null;
}

export interface StockReceiptPage {
  readonly receipts: readonly StockReceipt[];
  readonly nextCursor: string | null;
}

/**
 * Receipts of the platform's own stock (architecture doc, "Stock"): a delivery from a supplier
 * raises the count on hand and updates the weighted average cost, which own-stock order lines
 * will carry as their unit cost. Only an offer of the platform's store takes receipts (409
 * `offers.not_own_stock`): marketplace sellers count their own shelves. Each receipt is an
 * append-only row, publishes `OfferChanged` with the new count and is audited.
 */
export class StockReceipts {
  constructor(
    private readonly offers: OffersRepository,
    private readonly stock: StockRepository,
    private readonly receipts: StockReceiptsRepository,
    private readonly copies: SellerCopiesRepository,
    private readonly uow: UnitOfWork,
    private readonly events: OfferEvents,
  ) {}

  async receive(
    input: ReceiveStockInput,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<{ readonly receipt: StockReceipt; readonly offer: OfferState }> {
    const unitCost = costOf(input.unitCost);
    return this.uow.run(async () => {
      const offer = await this.offers.find(input.offerId);
      if (offer === undefined) throw new DomainError('common.not_found');
      if (offer.status === 'withdrawn') throw new DomainError('offers.offer_withdrawn');
      const seller = await this.copies.find(offer.sellerId);
      if (seller?.isPlatform !== true) throw new DomainError('offers.not_own_stock');
      const before = await this.stock.lock(offer.id);
      if (before === undefined) throw new DomainError('common.not_found');
      const after = stockAfterReceipt(before, input.quantity, unitCost);
      const stock = await this.stock.receive(offer.id, after.onHand, after.averageCost, now);
      const receipt = await this.receipts.insert({
        offerId: offer.id,
        quantity: input.quantity,
        unitCost,
        reference: input.reference,
        receivedOn: input.receivedOn,
        onHandAfter: stock.onHand,
        averageCostAfter: after.averageCost,
        recordedBy: actorUserId,
      });
      const state = await this.events.changed(offer, { stock, seller });
      await this.events.audit(offer, {
        action: 'stock.received',
        changedFields: ['onHand', 'averageCost'],
        before: { onHand: before.onHand, averageCost: before.averageCost?.toJSON() ?? null },
        after: { onHand: stock.onHand, averageCost: stock.averageCost?.toJSON() ?? null },
      });
      return { receipt, offer: state };
    });
  }

  async list(filter: StockReceiptFilter): Promise<StockReceiptPage> {
    const rows = await this.receipts.list(filter);
    const page = rows.slice(0, filter.limit);
    return {
      receipts: page,
      nextCursor: rows.length > filter.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
