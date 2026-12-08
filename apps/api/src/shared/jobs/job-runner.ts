import { type BeforeApplicationShutdown, Inject, Injectable, Logger } from '@nestjs/common';
import { type Job, type Processor, UnrecoverableError, Worker } from 'bullmq';
import { PinoLogger } from 'nestjs-pino';
import { ERROR_REPORTER, type ErrorReporter } from '../sentry/error-reporter.js';
import { JOBS_CONFIG, type JobsConfig } from './config.js';
import { Queues } from './queues.js';

/** Cron patterns run in Cairo time, so "the 1st at 00:00" means the Egyptian month end. */
export const CAIRO = 'Africa/Cairo';

export interface JobDefinition<Data = unknown> {
  readonly queue: string;
  /** Jobs of this queue handled at once by this process (default 5). */
  readonly concurrency?: number;
  process(job: Job<Data>): Promise<void>;
}

export interface Schedule<Data = unknown> {
  readonly queue: string;
  /** Stable id; scheduling it again with new timing replaces the old one. */
  readonly id: string;
  /** A cron pattern in Cairo time, or `every` milliseconds. */
  readonly pattern?: string;
  readonly every?: number;
  readonly data?: Data;
}

interface Closable {
  close(): Promise<void>;
}

/**
 * Runs BullMQ workers in the worker process: one per queue, every log line of a job carrying
 * its queue, job id and the request id it came from, and Sentry told about jobs that failed
 * for good. Shutdown closes the workers before the database pool goes, so running jobs finish
 * (ECS allows 120 s).
 */
@Injectable()
export class JobRunner implements BeforeApplicationShutdown {
  private readonly logger = new Logger(JobRunner.name);
  private readonly workers: Closable[] = [];

  constructor(
    @Inject(JOBS_CONFIG) private readonly config: JobsConfig,
    private readonly queues: Queues,
    private readonly pino: PinoLogger,
    @Inject(ERROR_REPORTER) private readonly reporter: ErrorReporter,
  ) {}

  start<Data>(definition: JobDefinition<Data>): Worker<Data> {
    const processor: Processor<Data, void> = (job) =>
      this.pino.runInContext(() => definition.process(job), {
        bindings: { queue: definition.queue, jobId: job.id, requestId: requestIdOf(job.data) },
      });
    const worker = new Worker<Data, void>(definition.queue, processor, {
      connection: { ...this.config.redis },
      prefix: this.config.prefix,
      concurrency: definition.concurrency ?? 5,
    });
    worker.on('failed', (job, error) => {
      this.onFailed(definition.queue, job, error);
    });
    worker.on('error', (error) => {
      this.logger.error({ msg: 'worker error', queue: definition.queue, err: error });
    });
    this.workers.push(worker);
    return worker;
  }

  /** Registers (or updates) a repeating job. The worker calls this at startup; it is idempotent. */
  async schedule(schedule: Schedule): Promise<void> {
    const repeat =
      schedule.pattern !== undefined
        ? { pattern: schedule.pattern, tz: CAIRO }
        : { every: schedule.every ?? 0 };
    if (schedule.pattern === undefined && schedule.every === undefined) {
      throw new Error(`Schedule ${schedule.id} needs a cron pattern or an interval`);
    }
    await this.queues
      .get(schedule.queue)
      .upsertJobScheduler(schedule.id, repeat, { name: schedule.id, data: schedule.data });
  }

  private onFailed(queue: string, job: Job | undefined, error: Error): void {
    const attempts = job?.opts.attempts ?? 1;
    const final =
      job === undefined || error instanceof UnrecoverableError || job.attemptsMade >= attempts;
    const line = {
      msg: final ? 'job failed for good' : 'job attempt failed',
      queue,
      jobId: job?.id,
      attempt: job?.attemptsMade,
      attempts,
      err: error,
    };
    if (final) {
      this.logger.error(line);
      const requestId = requestIdOf(job?.data);
      this.reporter.report(error, {
        kind: 'job',
        ...(requestId === undefined ? {} : { requestId }),
      });
    } else {
      this.logger.warn(line);
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.close()));
    this.workers.length = 0;
  }
}

/** Event envelopes carry the request they came from; other job data may not. */
function requestIdOf(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const context: unknown = (data as { requestContext?: unknown }).requestContext;
  if (typeof context !== 'object' || context === null) return undefined;
  const requestId: unknown = (context as { requestId?: unknown }).requestId;
  return typeof requestId === 'string' ? requestId : undefined;
}
