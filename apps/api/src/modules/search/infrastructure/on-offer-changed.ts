import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { SearchIndexer } from '../application/indexer.js';
import { offerCopyFromEvent } from '../domain/copies.js';

export const OFFER_EVENT = 'offers.OfferChanged';

/**
 * Keeps the copy of each offer: whether it passes, where, its price and stock. Offers are joined
 * at query time, so no document is rebuilt. Same transaction and sequence rule as the catalog consumer.
 */
@Injectable()
@Subscribes({ consumer: 'search', events: [OFFER_EVENT] })
export class OnOfferChanged implements EventHandler {
  private readonly logger = new Logger(OnOfferChanged.name);

  constructor(private readonly indexer: SearchIndexer) {}

  async handle(event: DomainEvent): Promise<void> {
    const copy = offerCopyFromEvent(event.payload, event.sequenceNumber);
    if (copy === undefined) {
      throw new UnrecoverableError(`${event.type} ${event.id} is not an offer`);
    }
    const outcome = await this.indexer.applyOffer(copy);
    this.logger.log({
      msg: 'search offer copy',
      eventId: event.id,
      offerId: copy.offerId,
      productId: copy.productId,
      sellable: copy.sellable,
      outcome,
    });
  }
}
