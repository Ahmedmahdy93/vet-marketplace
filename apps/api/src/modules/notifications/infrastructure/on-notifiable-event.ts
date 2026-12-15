import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { Deliveries } from '../application/deliveries.js';
import { NOTIFIED_EVENTS } from '../domain/triggers.js';

/**
 * Every event that sends a message lands here (architecture doc: Notifications is an outbox
 * consumer). The worker runs it in one transaction with the consumer's processed_events row,
 * and the rows it queues are unique per event, person and channel, so a redelivery adds nothing.
 * The provider is never called here: the relay and the channel jobs do that afterwards.
 */
@Injectable()
@Subscribes({ consumer: 'notifications', events: NOTIFIED_EVENTS })
export class OnNotifiableEvent implements EventHandler {
  private readonly logger = new Logger(OnNotifiableEvent.name);

  constructor(private readonly deliveries: Deliveries) {}

  async handle(event: DomainEvent): Promise<void> {
    const outcome = await this.deliveries.queueForEvent(event);
    if (outcome === undefined) {
      throw new UnrecoverableError(
        `${event.type} ${event.id} is not an event a message is sent for`,
      );
    }
    this.logger.log({ msg: 'deliveries queued', eventId: event.id, type: event.type, ...outcome });
  }
}
