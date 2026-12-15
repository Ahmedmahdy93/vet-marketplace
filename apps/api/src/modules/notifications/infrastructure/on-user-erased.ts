import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { Deliveries } from '../application/deliveries.js';

/** Erasure (architecture doc, "Data protection"): the addresses and texts of the person's messages go. */
@Injectable()
@Subscribes({ consumer: 'notifications', events: ['identity.UserErased'] })
export class OnUserErased implements EventHandler {
  private readonly logger = new Logger(OnUserErased.name);

  constructor(private readonly deliveries: Deliveries) {}

  async handle(event: DomainEvent): Promise<void> {
    const userId = event.payload.userId;
    if (typeof userId !== 'string' || userId === '') {
      throw new UnrecoverableError(`identity.UserErased ${event.id} carries no userId`);
    }
    const cleared = await this.deliveries.eraseUser(userId);
    this.logger.log({ msg: 'deliveries cleared for erased user', eventId: event.id, cleared });
  }
}
