import { DiscoveryService } from '@nestjs/core';
import type { DomainEvent } from './envelope.js';

export interface SubscriptionOptions {
  /** The consuming module's schema name: its `processed_events` table records what it handled. */
  readonly consumer: string;
  /**
   * Event types such as `orders.OrderPlaced`; `*.AuditRecorded` for that event from every module
   * (Platform's audit log); `'*'` for every event (Analytics' archive).
   */
  readonly events: readonly string[] | '*';
}

/**
 * Marks a provider as an event handler. The worker runs it for each event of the listed types,
 * inside one transaction with the consumer's `processed_events` row, so a redelivered event
 * changes nothing. Throwing fails the attempt and BullMQ retries; throw `UnrecoverableError`
 * for a failure retrying cannot fix.
 */
export const Subscribes = DiscoveryService.createDecorator<SubscriptionOptions>();

export interface EventHandler<Payload extends Record<string, unknown> = Record<string, unknown>> {
  handle(event: DomainEvent<Payload>): Promise<void>;
}
