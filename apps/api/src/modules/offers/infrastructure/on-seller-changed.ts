import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { SellerCopies } from '../application/seller-copies.js';

/** The seller events that carry the seller's whole state (see the Sellers module). */
export const SELLER_STATE_EVENTS = [
  'sellers.SellerUpdated',
  'sellers.SellerApproved',
  'sellers.SellerSuspended',
  'sellers.SellerReinstated',
  'sellers.SellerClosed',
] as const;

/**
 * Keeps this module's copy of the sellers (application/seller-copies.ts). The worker runs it in
 * one transaction with the consumer's processed_events row and the offers it republishes, so a
 * redelivery changes nothing and an event out of order is skipped by the sequence rule.
 */
@Injectable()
@Subscribes({ consumer: 'offers', events: [...SELLER_STATE_EVENTS] })
export class OnSellerChanged implements EventHandler {
  private readonly logger = new Logger(OnSellerChanged.name);

  constructor(private readonly copies: SellerCopies) {}

  async handle(event: DomainEvent): Promise<void> {
    const result = await this.copies.apply(event);
    if (result.outcome === 'malformed') {
      throw new UnrecoverableError(
        `${event.type} ${event.id} is not a seller state this module can apply`,
      );
    }
    this.logger.log({
      msg: 'applied a seller event',
      eventId: event.id,
      eventType: event.type,
      sellerId: event.aggregateId,
      ...result,
    });
  }
}
