import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { ProductMerges } from '../application/product-merges.js';

export const PRODUCT_MERGED_EVENT = 'catalog.ProductMerged';

/**
 * Moves the offers of a product Catalog merged into another (application/product-merges.ts).
 * The worker runs it in one transaction with the consumer's processed_events row and the
 * offers it republishes, so a redelivery changes nothing.
 */
@Injectable()
@Subscribes({ consumer: 'offers', events: [PRODUCT_MERGED_EVENT] })
export class OnProductMerged implements EventHandler {
  private readonly logger = new Logger(OnProductMerged.name);

  constructor(private readonly merges: ProductMerges) {}

  async handle(event: DomainEvent): Promise<void> {
    const result = await this.merges.apply(event);
    if (result.outcome === 'malformed') {
      throw new UnrecoverableError(
        `${event.type} ${event.id} is not a merge this module can apply`,
      );
    }
    this.logger.log({
      msg: 'moved the offers of a merged product',
      eventId: event.id,
      productId: event.aggregateId,
      ...result,
    });
  }
}
