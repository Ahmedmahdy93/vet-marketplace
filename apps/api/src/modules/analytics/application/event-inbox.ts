import type { DomainEvent } from '../../../shared/events/index.js';
import { isArchived } from '../domain/event-facts.js';
import type { ArchiveRepository } from './ports.js';

export type InboxOutcome = 'stored' | 'duplicate' | 'not_archived';

/**
 * The inbox (architecture doc, "Analytics": each event is first stored in
 * `analytics.domain_events` by event id and committed; a second transaction projects it). It runs
 * in the consumer's transaction, so the event is kept even when projecting it fails, and checkout
 * never waits for Analytics.
 */
export class EventInbox {
  constructor(private readonly archive: ArchiveRepository) {}

  async receive(event: DomainEvent): Promise<InboxOutcome> {
    if (!isArchived(event.type)) return 'not_archived';
    return (await this.archive.store(event)) ? 'stored' : 'duplicate';
  }
}
