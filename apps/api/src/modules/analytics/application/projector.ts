import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  describeError,
  MAX_ATTEMPTS,
  RETRY_BASE_SECONDS,
  RETRY_CAP_SECONDS,
} from '../domain/archive.js';
import type { ArchiveRepository, ArchiveStatus, FailureReporter } from './ports.js';
import type { Projections } from './projections.js';

/** Events read per query; a run goes on while a full batch made progress and time is left. */
export const PROJECTION_BATCH = 200;

/** A run stops starting new events after this long, so the next minute's run is not held up. */
export const PROJECTION_BUDGET_MS = 50_000;

export type ProjectionOutcome = 'projected' | 'failed' | 'skipped';

export interface ProjectionRun {
  readonly projected: number;
  readonly failed: number;
  readonly skipped: number;
}

/**
 * The projector (architecture doc, "Analytics": a second transaction projects each stored event
 * and sets projected_at). The worker runs it every minute: the events due, oldest first, each in
 * its own transaction under a row lock, so two projectors never apply the same event. A failure
 * rolls the projection back and is counted on the row with its error and the time of the next
 * try; after the last try the event waits for a replay and Sentry hears of it.
 */
export class Projector {
  constructor(
    private readonly archive: ArchiveRepository,
    private readonly projections: Projections,
    private readonly uow: UnitOfWork,
    private readonly reporter: FailureReporter,
  ) {}

  async runDue(
    options: { readonly batch?: number; readonly budgetMs?: number } = {},
  ): Promise<ProjectionRun> {
    const batch = options.batch ?? PROJECTION_BATCH;
    const stopAt = Date.now() + (options.budgetMs ?? PROJECTION_BUDGET_MS);
    const run = { projected: 0, failed: 0, skipped: 0 };
    for (;;) {
      const ids = await this.archive.due(batch, MAX_ATTEMPTS);
      let progress = 0;
      for (const eventId of ids) {
        if (Date.now() >= stopAt) return run;
        const outcome = await this.projectOne(eventId);
        run[outcome] += 1;
        if (outcome !== 'skipped') progress += 1;
      }
      // A batch another projector holds whole would come back at once: leave it to that one.
      if (ids.length < batch || progress === 0) return run;
    }
  }

  async projectOne(eventId: string): Promise<ProjectionOutcome> {
    try {
      return await this.uow.run(async (): Promise<ProjectionOutcome> => {
        const event = await this.archive.lockWaiting(eventId);
        if (event === undefined) return 'skipped';
        await this.projections.apply(event);
        await this.archive.markProjected(eventId);
        return 'projected';
      });
    } catch (error) {
      const attempts = await this.uow.run(() =>
        this.archive.recordFailure(eventId, describeError(error), {
          baseSeconds: RETRY_BASE_SECONDS,
          capSeconds: RETRY_CAP_SECONDS,
        }),
      );
      if (attempts >= MAX_ATTEMPTS) this.reporter.report(error, { kind: 'analytics.project' });
      return 'failed';
    }
  }

  /** Gives every event that used its tries a fresh set; the next run projects them. Answers how many. */
  replayFailed(): Promise<number> {
    return this.uow.run(() => this.archive.resetFailed(MAX_ATTEMPTS));
  }

  status(): Promise<ArchiveStatus> {
    return this.archive.status(MAX_ATTEMPTS);
  }
}
