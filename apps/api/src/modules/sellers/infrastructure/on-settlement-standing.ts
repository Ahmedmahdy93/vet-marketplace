import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { SettlementStandings } from '../application/settlement-standings.js';

/** What this module reads of Commission's statement events: the store's standing. */
const Standing = z.object({
  statementId: z.uuid(),
  sellerId: z.uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  overdueCount: z.int().min(0),
  standingVersion: z.int().min(1),
});

/**
 * Commission publishes the store's settlement standing with every statement found overdue and
 * every payment or reversal recorded; this module suspends or reinstates the store from it (see
 * application/settlement-standings.ts). The worker runs it in one transaction with the consumer's
 * processed_events row, and an older standing than the one held changes nothing, so redeliveries
 * and events out of order are harmless.
 */
@Injectable()
@Subscribes({
  consumer: 'sellers',
  events: ['commission.SettlementOverdue', 'commission.SettlementPaymentRecorded'],
})
export class OnSettlementStanding implements EventHandler {
  private readonly logger = new Logger(OnSettlementStanding.name);

  constructor(private readonly standings: SettlementStandings) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = Standing.safeParse(event.payload);
    if (!parsed.success || parsed.data.statementId !== event.aggregateId) {
      throw new UnrecoverableError(`${event.type} ${event.id} carries no settlement standing`);
    }
    const standing = parsed.data;
    const outcome = await this.standings.apply({
      sellerId: standing.sellerId,
      overdueCount: standing.overdueCount,
      sequence: standing.standingVersion,
      month: standing.month,
    });
    this.logger.log({
      msg: 'settlement standing applied',
      eventId: event.id,
      sellerId: standing.sellerId,
      overdueCount: standing.overdueCount,
      outcome,
    });
  }
}
