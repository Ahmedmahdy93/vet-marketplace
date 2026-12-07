import { Injectable, Logger } from '@nestjs/common';
import { CurrentContext } from '../context/work-context.js';
import { uuidv7 } from '../ids/uuidv7.js';
import { Queues } from '../jobs/queues.js';
import {
  consumerQueue,
  deliveryJobId,
  type DomainEvent,
  EVENT_TYPE_PATTERN,
  type EventActor,
} from './envelope.js';
import { SubscriptionRegistry } from './subscription-registry.js';

export interface TransientPublishInput<Payload extends Record<string, unknown>> {
  readonly type: string;
  readonly schemaVersion?: number;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly payload: Payload;
  readonly actor?: EventActor | null;
}

/**
 * For events that change no data, such as `search.SearchPerformed`: no outbox row, straight to
 * the consumers' queues. Delivery is best effort: while Redis is down the event is dropped with
 * a warning, since nothing would be lost by not counting it.
 */
@Injectable()
export class TransientPublisher {
  private readonly logger = new Logger(TransientPublisher.name);

  constructor(
    private readonly queues: Queues,
    private readonly registry: SubscriptionRegistry,
    private readonly context: CurrentContext,
  ) {}

  /** Returns the event id, or undefined when the event could not be queued. */
  async publish<Payload extends Record<string, unknown>>(
    input: TransientPublishInput<Payload>,
  ): Promise<string | undefined> {
    if (!EVENT_TYPE_PATTERN.test(input.type)) {
      throw new Error(`Event type ${input.type} is not <module>.<EventName>`);
    }
    const event: DomainEvent = {
      id: uuidv7(),
      type: input.type,
      schemaVersion: input.schemaVersion ?? 1,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      sequenceNumber: 0,
      payload: input.payload,
      actor: input.actor ?? null,
      requestContext: this.context.get() ?? null,
      occurredAt: new Date().toISOString(),
    };
    try {
      await Promise.all(
        this.registry
          .consumersOf(event.type)
          .map((consumer) =>
            this.queues
              .get(consumerQueue(consumer))
              .add(event.type, event, { jobId: deliveryJobId(event.id, consumer) }),
          ),
      );
      return event.id;
    } catch (error) {
      this.logger.warn({ msg: 'transient event dropped', type: event.type, err: error });
      return undefined;
    }
  }
}
