import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { UserErasure } from '../application/erasure.js';

/**
 * Identity publishes `identity.UserErased` when an account is erased; this module then forgets
 * the person (see application/erasure.ts). The worker runs it in one transaction with the
 * consumer's processed_events row, so a redelivery changes nothing.
 */
@Injectable()
@Subscribes({ consumer: 'organizations', events: ['identity.UserErased'] })
export class OnUserErased implements EventHandler {
  private readonly logger = new Logger(OnUserErased.name);

  constructor(private readonly erasure: UserErasure) {}

  async handle(event: DomainEvent): Promise<void> {
    const userId = event.payload.userId;
    if (typeof userId !== 'string' || userId === '') {
      throw new UnrecoverableError(`identity.UserErased ${event.id} carries no userId`);
    }
    const result = await this.erasure.forgetUser(userId, new Date(event.occurredAt));
    this.logger.log({ msg: 'forgot an erased user', eventId: event.id, ...result });
  }
}
