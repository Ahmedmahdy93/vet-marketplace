import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { SearchIndexer } from '../application/indexer.js';
import { productCopyFromEvent, termCopyFromEvent } from '../domain/copies.js';

export const TERM_EVENT = 'catalog.CatalogTermUpdated';
/** `ProductMerged` is the duplicate's last event: deleted, so its documents go; its offers reach the survivor through Offers. */
export const PRODUCT_EVENTS = [
  'catalog.ProductUpdated',
  'catalog.ProductPublished',
  'catalog.ProductMerged',
] as const;

/**
 * Keeps the copies of Catalog's products and terms and rebuilds the documents they feed
 * (architecture doc, "Search per language"). Runs in the worker in one transaction with the
 * consumer's processed_events row; the sequence rule makes a redelivery a no-op. A payload that
 * is not a product or a term cannot be fixed by retrying.
 */
@Injectable()
@Subscribes({ consumer: 'search', events: [...PRODUCT_EVENTS, TERM_EVENT] })
export class OnCatalogChanged implements EventHandler {
  private readonly logger = new Logger(OnCatalogChanged.name);

  constructor(private readonly indexer: SearchIndexer) {}

  async handle(event: DomainEvent): Promise<void> {
    if (event.type === TERM_EVENT) {
      const copy = termCopyFromEvent(event.payload, event.sequenceNumber);
      if (copy === undefined) {
        throw new UnrecoverableError(`${event.type} ${event.id} is not a catalog term`);
      }
      const outcome = await this.indexer.applyTerm(copy);
      this.logger.log({
        msg: 'search term copy',
        eventId: event.id,
        eventType: event.type,
        termId: copy.termId,
        kind: copy.kind,
        outcome: outcome === 'stale' ? 'stale' : 'applied',
        rebuilt: outcome === 'stale' ? 0 : outcome,
      });
      return;
    }
    const copy = productCopyFromEvent(event.payload, event.sequenceNumber);
    if (copy === undefined) {
      throw new UnrecoverableError(`${event.type} ${event.id} is not a product`);
    }
    const outcome = await this.indexer.applyProduct(copy);
    this.logger.log({
      msg: 'search product copy',
      eventId: event.id,
      eventType: event.type,
      productId: copy.productId,
      outcome,
    });
  }
}
