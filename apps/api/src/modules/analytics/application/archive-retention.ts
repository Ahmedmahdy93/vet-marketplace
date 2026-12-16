import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { retentionCutoff } from '../domain/archive.js';
import { SINK_RETENTION_DAYS } from '../domain/sink.js';
import type { ArchiveRepository, BrowsingRepository, SinkRepository } from './ports.js';

/** Rows deleted per transaction. */
export const RETENTION_BATCH = 1_000;

/** The consumer's processed-event rows are kept 35 days: no delivery can repeat after that. */
export const PROCESSED_EVENTS_DAYS = 35;

/** Flush records are kept 7 days: no sealed view counter lives longer than three. */
export const VIEW_FLUSH_DAYS = 7;

export interface RetentionRun {
  readonly archived: number;
  readonly processed: number;
  readonly flushes: number;
  readonly sinkEvents: number;
}

/**
 * Deletes what Analytics no longer needs (architecture doc, "Privacy and consent": domain_events
 * 25 months): projected events older than 25 months (the facts they fed stay as long as their
 * orders; an event never projected stays until it is), the consumer's processed-event rows after
 * 35 days, flush records after 7 days and finished PostHog rows after 30 days.
 */
export class ArchiveRetention {
  constructor(
    private readonly archive: ArchiveRepository,
    private readonly browsing: BrowsingRepository,
    private readonly sink: SinkRepository,
    private readonly uow: UnitOfWork,
  ) {}

  async run(now: Date = new Date()): Promise<RetentionRun> {
    const archived = await this.inBatches((limit) =>
      this.archive.deleteProjectedBefore(retentionCutoff(now), limit),
    );
    const processed = await this.inBatches((limit) =>
      this.browsing.deleteProcessedBefore(daysBefore(now, PROCESSED_EVENTS_DAYS), limit),
    );
    const flushes = await this.uow.run(() =>
      this.browsing.deleteFlushesBefore(daysBefore(now, VIEW_FLUSH_DAYS)),
    );
    const sinkEvents = await this.inBatches((limit) =>
      this.sink.deleteFinishedBefore(daysBefore(now, SINK_RETENTION_DAYS), limit),
    );
    return { archived, processed, flushes, sinkEvents };
  }

  private async inBatches(deleteBatch: (limit: number) => Promise<number>): Promise<number> {
    let deleted = 0;
    for (;;) {
      const batch = await this.uow.run(() => deleteBatch(RETENTION_BATCH));
      deleted += batch;
      if (batch < RETENTION_BATCH) return deleted;
    }
  }
}

function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 86_400_000);
}
