import { z } from 'zod';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { DomainEvent } from '../../../shared/events/envelope.js';
import type { OfferEvents } from './offer-events.js';
import type { OffersRepository } from './ports.js';

export interface ProductMergeResult {
  /** `applied`: the offers now sit on the product that stays. `malformed`: not a merge this module can read. */
  readonly outcome: 'applied' | 'malformed';
  /** Offers moved to the survivor, withdrawn ones included. */
  readonly moved: number;
  /** Offers withdrawn first, because their seller already had a live offer on the survivor. */
  readonly withdrawn: number;
}

const MergePayload = z.object({ productId: z.uuid(), mergedIntoId: z.uuid() });

/**
 * What a catalog merge means for offers: the duplicate's offers move to the product that stays,
 * so sellers keep their prices and stock and buyers find them on the one page. A seller with a
 * live offer on both products keeps the survivor's; the duplicate's is withdrawn first (one live
 * offer per product and seller). Every moved offer republishes `OfferChanged`, so Search and the
 * storefront follow. Rerunning changes nothing: the duplicate has no offers left.
 */
export class ProductMerges {
  constructor(
    private readonly offers: OffersRepository,
    private readonly uow: UnitOfWork,
    private readonly events: OfferEvents,
  ) {}

  async apply(event: DomainEvent, now: Date = new Date()): Promise<ProductMergeResult> {
    const parsed = MergePayload.safeParse(event.payload);
    if (!parsed.success || parsed.data.productId !== event.aggregateId) {
      return { outcome: 'malformed', moved: 0, withdrawn: 0 };
    }
    const { productId, mergedIntoId } = parsed.data;
    return this.uow.run(async () => {
      let moved = 0;
      let withdrawn = 0;
      for (const offer of await this.offers.listByProduct(productId)) {
        let current = offer;
        if (offer.status !== 'withdrawn') {
          const clash = await this.offers.findLive(offer.sellerId, mergedIntoId);
          if (clash !== undefined) {
            const closed = await this.offers.setStatus(
              offer.id,
              [offer.status],
              'withdrawn',
              offer.version,
              now,
            );
            if (closed === undefined) throw new Error(`offer ${offer.id} changed under the merge`);
            current = closed;
            withdrawn += 1;
          }
        }
        const relocated = await this.offers.moveToProduct(current.id, mergedIntoId, now);
        if (relocated === undefined)
          throw new Error(`offer ${current.id} vanished under the merge`);
        await this.events.changed(relocated);
        moved += 1;
      }
      return { outcome: 'applied', moved, withdrawn };
    });
  }
}
