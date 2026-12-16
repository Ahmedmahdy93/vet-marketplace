import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner, Queues } from '../../../shared/jobs/index.js';
import { ArchiveRetention } from '../application/archive-retention.js';
import { NightlyCheck } from '../application/nightly-check.js';
import type { ProjectionQueue } from '../application/ports.js';
import { ViewFlush } from '../application/product-views.js';
import { Projector } from '../application/projector.js';
import { SinkRelay } from '../application/sink-relay.js';

/**
 * The worker's Analytics jobs: the projector every minute (one run at a time; a replay queues one
 * at once), PostHog's server events every minute, the product-view counters every five minutes,
 * the nightly check at 04:25 Cairo time and the retention at 04:50.
 */
@Injectable()
export class AnalyticsJobs implements OnApplicationBootstrap, ProjectionQueue {
  static readonly PROJECT_QUEUE = 'analytics.project';
  static readonly RECONCILE_QUEUE = 'analytics.reconcile';
  static readonly RETENTION_QUEUE = 'analytics.retention';
  static readonly SINK_QUEUE = 'analytics.sink';
  static readonly VIEWS_FLUSH_QUEUE = 'analytics.views_flush';
  private readonly logger = new Logger(AnalyticsJobs.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly queues: Queues,
    private readonly projector: Projector,
    private readonly check: NightlyCheck,
    private readonly retention: ArchiveRetention,
    private readonly sinkRelay: SinkRelay,
    private readonly viewFlush: ViewFlush,
    private readonly context: CurrentContext,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: AnalyticsJobs.PROJECT_QUEUE,
      concurrency: 1,
      process: async () => {
        const run = await this.projector.runDue();
        if (run.projected + run.failed > 0) {
          this.logger.log({ msg: 'projected archived events', ...run });
        }
      },
    });
    this.runner.start({
      queue: AnalyticsJobs.RECONCILE_QUEUE,
      concurrency: 1,
      process: async () => {
        const results = await this.check.run();
        this.logger.log({
          msg: 'checked analytics against orders and statements',
          checks: results.map((result) => ({
            checkKind: result.checkKind,
            period: result.period,
            checked: result.checked,
            gaps: result.gaps.length,
          })),
        });
      },
    });
    this.runner.start({
      queue: AnalyticsJobs.RETENTION_QUEUE,
      concurrency: 1,
      process: async () => {
        const deleted = await this.retention.run();
        this.logger.log({ msg: 'deleted analytics rows past retention', ...deleted });
      },
    });
    this.runner.start({
      queue: AnalyticsJobs.SINK_QUEUE,
      concurrency: 1,
      process: async () => {
        const run = await this.sinkRelay.runDue();
        if (run.sent + run.skipped + run.failed > 0 || run.interrupted) {
          this.logger.log({ msg: 'sent server events', ...run });
        }
      },
    });
    this.runner.start({
      queue: AnalyticsJobs.VIEWS_FLUSH_QUEUE,
      concurrency: 1,
      process: async () => {
        const run = await this.viewFlush.run();
        if (run.flushes > 0) this.logger.log({ msg: 'flushed product views', ...run });
      },
    });
    await this.runner.schedule({
      queue: AnalyticsJobs.PROJECT_QUEUE,
      id: 'project-archived-events',
      every: 60_000,
    });
    await this.runner.schedule({
      queue: AnalyticsJobs.RECONCILE_QUEUE,
      id: 'check-analytics',
      pattern: '25 4 * * *',
    });
    await this.runner.schedule({
      queue: AnalyticsJobs.RETENTION_QUEUE,
      id: 'delete-old-archived-events',
      pattern: '50 4 * * *',
    });
    await this.runner.schedule({
      queue: AnalyticsJobs.SINK_QUEUE,
      id: 'send-server-events',
      every: 60_000,
    });
    await this.runner.schedule({
      queue: AnalyticsJobs.VIEWS_FLUSH_QUEUE,
      id: 'flush-product-views',
      every: 5 * 60_000,
    });
  }

  /** A projector run now; a request while one waits joins it. */
  async enqueue(): Promise<void> {
    await this.queues
      .get(AnalyticsJobs.PROJECT_QUEUE)
      .add(
        'replay',
        { requestContext: this.context.get() ?? null },
        { deduplication: { id: `${AnalyticsJobs.PROJECT_QUEUE}.replay` } },
      );
  }
}
