import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner, Queues } from '../../../shared/jobs/index.js';
import { OverdueStatements } from '../application/overdue-statements.js';
import type { StatementQueue } from '../application/ports.js';
import { StatementRun } from '../application/statement-run.js';
import { MONTH_PATTERN } from '../domain/statement.js';

/** Puts a seller's statement for a month on the worker's queue, once while it waits or runs. */
@Injectable()
export class BullStatementQueue implements StatementQueue {
  static readonly QUEUE = 'commission.statement';

  constructor(
    private readonly queues: Queues,
    private readonly context: CurrentContext,
  ) {}

  async enqueue(job: { readonly sellerId: string; readonly month: string }): Promise<void> {
    await this.queues
      .get(BullStatementQueue.QUEUE)
      .add(
        'issue',
        { sellerId: job.sellerId, month: job.month, requestContext: this.context.get() ?? null },
        { deduplication: { id: `settlement-${job.sellerId}-${job.month}` } },
      );
  }
}

const IssueJob = z.object({ sellerId: z.uuid(), month: z.string().regex(MONTH_PATTERN) });

/**
 * The statement run as worker jobs (architecture doc, "Monthly settlement"): at 03:00 Cairo time
 * on the 1st, after the last closings of the month that ended, one job queues one job per seller
 * with lines or adjustments waiting, deduplicated by `settlement-<sellerId>-<yyyy-mm>` while it
 * waits or runs; each issues that seller's statement, so one seller's bad data fails only its own
 * job. Staff queue a month again with `POST /v1/admin/statements/runs`. Every day at 03:30 Cairo
 * time `commission.overdue` marks the statements still unpaid after their due date and the grace
 * days as overdue.
 */
@Injectable()
export class StatementJobs implements OnApplicationBootstrap {
  static readonly RUN_QUEUE = 'commission.statement_run';
  static readonly OVERDUE_QUEUE = 'commission.overdue';
  private readonly logger = new Logger(StatementJobs.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly run: StatementRun,
    private readonly overdue: OverdueStatements,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: StatementJobs.RUN_QUEUE,
      concurrency: 1,
      process: async () => {
        const queued = await this.run.queueEndedMonth();
        this.logger.log({ msg: 'queued the monthly statements', ...queued });
      },
    });
    this.runner.start({
      queue: BullStatementQueue.QUEUE,
      concurrency: 5,
      process: async (job) => {
        const parsed = IssueJob.safeParse(job.data);
        if (!parsed.success)
          throw new UnrecoverableError(`Statement job ${String(job.id)} has no seller and month`);
        const { sellerId, month } = parsed.data;
        const outcome = await this.run.issue(sellerId, month);
        this.logger.log({
          msg: 'statement run for a seller',
          sellerId,
          month,
          outcome: outcome.kind,
          ...('statement' in outcome ? { statementId: outcome.statement.id } : {}),
        });
      },
    });
    this.runner.start({
      queue: StatementJobs.OVERDUE_QUEUE,
      concurrency: 1,
      process: async () => {
        const flagged = await this.overdue.flag();
        this.logger.log({ msg: 'marked unpaid statements overdue', flagged });
      },
    });
    await this.runner.schedule({
      queue: StatementJobs.RUN_QUEUE,
      id: 'monthly-statements',
      pattern: '0 3 1 * *',
    });
    await this.runner.schedule({
      queue: StatementJobs.OVERDUE_QUEUE,
      id: 'overdue-statements',
      pattern: '30 3 * * *',
    });
  }
}
