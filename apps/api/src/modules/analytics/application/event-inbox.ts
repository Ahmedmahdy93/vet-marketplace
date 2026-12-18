import type { DomainEvent } from '../../../shared/events/index.js';
import { withoutFreeText } from '../domain/archive.js';
import { SEARCH_PERFORMED, searchCountOf } from '../domain/browsing.js';
import { isArchived } from '../domain/event-facts.js';
import type { ArchiveRepository, BrowsingRepository } from './ports.js';

export type InboxOutcome = 'stored' | 'duplicate' | 'counted' | 'not_archived';

/**
 * The inbox (architecture doc, "Analytics": each event is first stored in
 * `analytics.domain_events` by event id and committed; a second transaction projects it). It runs
 * in the consumer's transaction, so the event is kept even when projecting it fails, and checkout
 * never waits for Analytics. Searches are not archived: each one is counted as it arrives, under
 * its day, language and scrubbed term, and the consumer's processed-events row keeps a
 * redelivered search from counting twice.
 */
export class EventInbox {
  constructor(
    private readonly archive: ArchiveRepository,
    private readonly browsing: BrowsingRepository,
  ) {}

  async receive(event: DomainEvent): Promise<InboxOutcome> {
    if (event.type === SEARCH_PERFORMED) {
      const search = searchCountOf(event.payload, new Date(event.occurredAt));
      if (search === null) return 'not_archived';
      await this.browsing.countSearch(search);
      return 'counted';
    }
    if (!isArchived(event.type)) return 'not_archived';
    const payload = withoutFreeText(event.payload) as DomainEvent['payload'];
    return (await this.archive.store({ ...event, payload })) ? 'stored' : 'duplicate';
  }
}
