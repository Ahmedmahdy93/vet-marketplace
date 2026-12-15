import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { CommissionTerms } from '../application/commission-terms.js';

/** What this module reads of `sellers.SellerApproved`; the rest of the seller's state is Offers' business. */
const ApprovedSeller = z.object({ sellerId: z.uuid(), isPlatform: z.boolean() });

/**
 * Opens a seller's commission terms when staff approve it (architecture doc, "Commission
 * history"). The worker runs it in one transaction with the consumer's processed_events row; a
 * seller that already has terms keeps them, so a redelivery changes nothing.
 */
@Injectable()
@Subscribes({ consumer: 'commission', events: ['sellers.SellerApproved'] })
export class OnSellerApproved implements EventHandler {
  private readonly logger = new Logger(OnSellerApproved.name);

  constructor(private readonly terms: CommissionTerms) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = ApprovedSeller.safeParse(event.payload);
    if (!parsed.success || parsed.data.sellerId !== event.aggregateId) {
      throw new UnrecoverableError(`${event.type} ${event.id} does not carry an approved seller`);
    }
    const outcome = await this.terms.openForSeller(
      parsed.data.sellerId,
      parsed.data.isPlatform,
      new Date(event.occurredAt),
    );
    this.logger.log({
      msg: 'commission terms of an approved seller',
      eventId: event.id,
      sellerId: parsed.data.sellerId,
      outcome,
    });
  }
}
