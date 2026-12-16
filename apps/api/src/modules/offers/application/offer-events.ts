import { auditEvent, type AuditRecord } from '../../../shared/events/audit.js';
import {
  type Offer,
  offerEventPayload,
  type PriceTier,
  type StockLevel,
  stockLowPayload,
} from '../domain/offer.js';
import type { SellerCopy } from '../domain/seller-copy.js';
import type {
  EventPublisher,
  OffersRepository,
  PriceTiersRepository,
  SellerCopiesRepository,
  StockRepository,
} from './ports.js';

/** An offer with everything readers need beside it. */
export interface OfferState {
  readonly offer: Offer;
  readonly tiers: readonly PriceTier[];
  readonly stock: StockLevel;
  /** Undefined until the seller's first event has been applied. */
  readonly seller: SellerCopy | undefined;
}

/**
 * How this module publishes (architecture doc, "Modules and boundaries"): every `OfferChanged`
 * carries the offer's whole state and the governorates where it passes, numbered by the offer's
 * own event sequence, which grows with every event so stock changes never touch the version
 * buyers and sellers compare.
 */
export class OfferEvents {
  constructor(
    private readonly events: EventPublisher,
    private readonly offers: OffersRepository,
    private readonly tiers: PriceTiersRepository,
    private readonly stock: StockRepository,
    private readonly sellers: SellerCopiesRepository,
  ) {}

  /** Loads what `known` leaves out, then publishes `offers.OfferChanged`. Returns the state it published. */
  async changed(offer: Offer, known: Partial<Omit<OfferState, 'offer'>> = {}): Promise<OfferState> {
    const state = await this.state(offer, known);
    await this.events.publish({
      type: 'offers.OfferChanged',
      aggregateType: 'offer',
      aggregateId: offer.id,
      sequenceNumber: await this.offers.nextEventSequence(offer.id),
      payload: offerEventPayload(offer, state.tiers, state.stock, state.seller),
    });
    return state;
  }

  /** `offers.StockLow`: the available quantity fell to the offer's threshold or below. */
  async stockLow(offer: Offer, stock: StockLevel): Promise<void> {
    await this.events.publish({
      type: 'offers.StockLow',
      aggregateType: 'offer',
      aggregateId: offer.id,
      sequenceNumber: await this.offers.nextEventSequence(offer.id),
      payload: stockLowPayload(offer, stock),
    });
  }

  /**
   * The audit log entry of a change staff made to an offer (`offers.AuditRecorded`), numbered
   * like every other event of the offer: by the next event sequence number.
   */
  async audit(offer: Offer, record: Omit<AuditRecord, 'entityType' | 'entityId'>): Promise<void> {
    await this.events.publish(
      auditEvent({
        module: 'offers',
        aggregateId: offer.id,
        sequenceNumber: await this.offers.nextEventSequence(offer.id),
        record: { ...record, entityType: 'offers.offer', entityId: offer.id },
      }),
    );
  }

  /** The offer with its tiers, stock and seller copy, reading what `known` does not give. */
  async state(offer: Offer, known: Partial<Omit<OfferState, 'offer'>> = {}): Promise<OfferState> {
    const [tiers, stock, seller] = await Promise.all([
      known.tiers ?? this.tiers.list(offer.id),
      known.stock ?? this.stock.find(offer.id),
      'seller' in known ? known.seller : this.sellers.find(offer.sellerId),
    ]);
    if (stock === undefined) throw new Error(`Offer ${offer.id} has no stock row`);
    return { offer, tiers, stock, seller };
  }
}
