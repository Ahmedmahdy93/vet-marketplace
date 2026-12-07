import { LANGUAGES } from '@vet/i18n';
import { z } from 'zod';
import { PLATFORMS, type WorkContext } from '../context/work-context.js';

/** `<module>.<EventName>`, such as `orders.OrderPlaced`: a module publishes only its own events. */
export const EVENT_TYPE_PATTERN = /^[a-z]+\.[A-Z][A-Za-z0-9]*$/;

/** Who caused the event: a user id, or null when the system did (a scheduled job, a provider callback). */
export interface EventActor {
  readonly userId: string;
}

/**
 * What every event carries (architecture doc, "Modules and boundaries"), whether it went through
 * an outbox or was published transiently. Payloads never hold personal contact data: ids, codes,
 * amounts and product, category and seller names only.
 */
export interface DomainEvent<Payload = Record<string, unknown>> {
  /** UUIDv7, also the outbox row's id and the start of every job id made for the event. */
  readonly id: string;
  readonly type: string;
  readonly schemaVersion: number;
  readonly aggregateType: string;
  readonly aggregateId: string;
  /** Grows with every change of the aggregate; a copy applies only higher numbers than it holds. */
  readonly sequenceNumber: number;
  readonly payload: Payload;
  readonly actor: EventActor | null;
  readonly requestContext: WorkContext | null;
  /** ISO 8601 with offset, as PostgreSQL recorded it. */
  readonly occurredAt: string;
}

const actorSchema = z.object({ userId: z.string().min(1) });

const requestContextSchema = z.object({
  requestId: z.string().min(1),
  language: z.enum(LANGUAGES),
  organizationId: z.string().min(1).optional(),
  platform: z.enum(PLATFORMS).optional(),
  appVersion: z.string().min(1).optional(),
});

/** Validates job data before a consumer runs; a job that fails it is unrecoverable. */
export const DomainEventSchema: z.ZodType<DomainEvent> = z.object({
  id: z.uuid(),
  type: z.string().regex(EVENT_TYPE_PATTERN),
  schemaVersion: z.int().min(1),
  aggregateType: z.string().min(1),
  aggregateId: z.string().min(1),
  sequenceNumber: z.int().min(0),
  payload: z.record(z.string(), z.unknown()),
  actor: actorSchema.nullable(),
  requestContext: requestContextSchema.nullable(),
  occurredAt: z.iso.datetime({ offset: true }),
});

/** The queue of a consumer: every event it subscribes to, from every module, arrives here in order. */
export function consumerQueue(consumer: string): string {
  return `events.${consumer}`;
}

/** The job id of one delivery: the relay and a transient publish both use it, so BullMQ drops duplicates. */
export function deliveryJobId(eventId: string, consumer: string): string {
  return `${eventId}-${consumer}`;
}
