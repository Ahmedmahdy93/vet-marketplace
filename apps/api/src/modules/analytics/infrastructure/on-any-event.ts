import { Injectable } from '@nestjs/common';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { EventInbox } from '../application/event-inbox.js';

/**
 * Analytics' inbox (architecture doc, "Analytics"): every event of every module reaches it, and
 * all but the transient ones are stored in `analytics.domain_events` by id, in one transaction
 * with the consumer's processed_events row. Nothing is projected here, so a projection that fails
 * never holds the queue up; the projector job picks the event up within a minute.
 */
@Injectable()
@Subscribes({ consumer: 'analytics', events: '*' })
export class OnAnyEvent implements EventHandler {
  constructor(private readonly inbox: EventInbox) {}

  async handle(event: DomainEvent): Promise<void> {
    await this.inbox.receive(event);
  }
}
