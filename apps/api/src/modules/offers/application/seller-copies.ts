import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { DomainEvent } from '../../../shared/events/envelope.js';
import { affectsOffers, sellerCopyFromEvent } from '../domain/seller-copy.js';
import type { OfferEvents } from './offer-events.js';
import type { OffersRepository, SellerCopiesRepository } from './ports.js';

export interface SellerCopyResult {
  /** `applied`: the copy now holds this event. `stale`: an equal or later event was held already. `malformed`: not a seller event this module can read. */
  readonly outcome: 'applied' | 'stale' | 'malformed';
  /** How many of the seller's offers were republished because the change reaches them. */
  readonly republished: number;
}

/**
 * The read copy of the sellers (architecture doc, "Best offer" and the sequence rule in "Modules
 * and boundaries"): every `sellers.Seller*` event carries the seller's whole state, so applying
 * one is replacing the copy, and only an event numbered higher than the one held is applied.
 * When the change reaches what offers publish, every live offer of the seller republishes
 * `OfferChanged` with the governorates where it now passes.
 */
export class SellerCopies {
  constructor(
    private readonly copies: SellerCopiesRepository,
    private readonly offers: OffersRepository,
    private readonly uow: UnitOfWork,
    private readonly events: OfferEvents,
  ) {}

  async apply(event: DomainEvent): Promise<SellerCopyResult> {
    const copy = sellerCopyFromEvent(event.payload, event.sequenceNumber);
    if (copy?.sellerId !== event.aggregateId) {
      return { outcome: 'malformed', republished: 0 };
    }
    return this.uow.run(async () => {
      const before = await this.copies.find(copy.sellerId);
      if (!(await this.copies.apply(copy))) return { outcome: 'stale', republished: 0 };
      if (!affectsOffers(before, copy)) return { outcome: 'applied', republished: 0 };
      const offers = await this.offers.listLiveBySeller(copy.sellerId);
      for (const offer of offers) await this.events.changed(offer, { seller: copy });
      return { outcome: 'applied', republished: offers.length };
    });
  }
}
