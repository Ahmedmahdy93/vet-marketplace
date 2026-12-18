import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { describeError, RETRY_BASE_SECONDS, RETRY_CAP_SECONDS } from '../domain/archive.js';
import {
  SINK_BATCH,
  SINK_REPORT_AFTER_ATTEMPTS,
  SinkRefusedError,
  type SkipReason,
} from '../domain/sink.js';
import type {
  AnalyticsSink,
  ConsentCheck,
  FailureReporter,
  SinkRepository,
  SinkStatus,
} from './ports.js';

export interface SinkRun {
  readonly sent: number;
  readonly skipped: number;
  readonly failed: number;
  /** True when a failure ended the run before every due row was tried. */
  readonly interrupted: boolean;
}

/**
 * The worker job `analytics.sink`, every minute: sends PostHog the server events waiting, oldest
 * first, outside any transaction (architecture doc, "Analytics": the sink asks Identity before
 * each server event). A capture for a person whose latest consent record does not grant analytics
 * is skipped, and so is every row while no sink is configured and every capture of a person
 * erased since it was queued. A request PostHog refuses fails
 * for good and Sentry hears of it; any other failure counts a try, waits 5 s doubling to 30 min,
 * and ends the run, since PostHog is likely down. The person deletion that follows an erasure
 * needs no consent and retries until it goes through.
 */
export class SinkRelay {
  constructor(
    private readonly rows: SinkRepository,
    private readonly sink: AnalyticsSink,
    private readonly consent: ConsentCheck,
    private readonly uow: UnitOfWork,
    private readonly reporter: FailureReporter,
  ) {}

  async runDue(limit: number = SINK_BATCH): Promise<SinkRun> {
    const due = await this.rows.due(limit);
    const run = { sent: 0, skipped: 0, failed: 0, interrupted: false };
    for (const row of due) {
      const skip = await this.skipReason(row.kind, row.distinctId);
      if (skip !== undefined) {
        await this.uow.run(() => this.rows.markSkipped(row.eventId, skip));
        run.skipped += 1;
        continue;
      }
      try {
        await this.sink.deliver(row);
      } catch (error) {
        if (error instanceof SinkRefusedError) {
          await this.uow.run(() => this.rows.markFailed(row.eventId, describeError(error)));
          this.reporter.report(error, { kind: 'analytics.sink' });
          run.failed += 1;
          continue;
        }
        const attempts = await this.uow.run(() =>
          this.rows.recordFailure(row.eventId, describeError(error), {
            baseSeconds: RETRY_BASE_SECONDS,
            capSeconds: RETRY_CAP_SECONDS,
          }),
        );
        if (attempts === SINK_REPORT_AFTER_ATTEMPTS) {
          this.reporter.report(error, { kind: 'analytics.sink' });
        }
        run.interrupted = true;
        return run;
      }
      await this.uow.run(() => this.rows.markSent(row.eventId));
      run.sent += 1;
    }
    return run;
  }

  status(): Promise<SinkStatus> {
    return this.rows.status();
  }

  get enabled(): boolean {
    return this.sink.enabled;
  }

  private async skipReason(
    kind: 'capture' | 'delete_person',
    distinctId: string,
  ): Promise<SkipReason | undefined> {
    if (!this.sink.enabled) return 'sink_off';
    if (kind === 'delete_person') return undefined;
    // Erased while the capture waited: PostHog would make the person again.
    if (await this.rows.isErased(distinctId)) return 'erased';
    return (await this.consent.isGranted(distinctId, 'analytics')) ? undefined : 'no_consent';
  }
}
