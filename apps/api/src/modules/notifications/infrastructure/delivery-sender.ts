import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { z } from 'zod';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner, Queues } from '../../../shared/jobs/index.js';
import { BREAKER_OPEN_MS, isCircuitOpen } from '../../../shared/messaging/index.js';
import { Deliveries } from '../application/deliveries.js';
import { CHANNELS, type Channel } from '../domain/template.js';
import { type SendJobData, sendQueue } from './delivery-queue.js';

const SendJobSchema: z.ZodType<SendJobData> = z.object({ deliveryId: z.uuid() });

/** Deliveries one worker process sends at once per channel; providers rate-limit anyway. */
const CONCURRENCY = 2;

/**
 * The channel jobs in the worker: one BullMQ worker per channel sends deliveries through the
 * provider with the default retry policy (10 attempts over about 40 minutes). When the
 * channel's breaker is open the whole queue waits 30 s without using an attempt
 * (architecture doc, "External providers and jobs").
 */
@Injectable()
export class DeliverySender implements OnApplicationBootstrap {
  private readonly logger = new Logger(DeliverySender.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly queues: Queues,
    private readonly deliveries: Deliveries,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.process === 'worker') this.start();
  }

  /** Starts the channel workers. Idempotent per process start. */
  start(): void {
    for (const channel of CHANNELS) {
      this.runner.start<SendJobData>({
        queue: sendQueue(channel),
        concurrency: CONCURRENCY,
        process: (job) => this.process(channel, job),
      });
    }
  }

  async process(channel: Channel, job: Job<SendJobData>): Promise<void> {
    const parsed = SendJobSchema.safeParse(job.data);
    if (!parsed.success) {
      throw new UnrecoverableError(
        `Job ${job.id ?? '?'} of ${sendQueue(channel)} names no delivery`,
      );
    }
    const attempts = job.opts.attempts ?? 1;
    const final = job.attemptsMade + 1 >= attempts;
    try {
      const outcome = await this.deliveries.send(parsed.data.deliveryId, { final });
      this.logger.log({ msg: 'delivery ' + outcome, channel, deliveryId: parsed.data.deliveryId });
    } catch (error) {
      if (isCircuitOpen(error)) {
        this.logger.warn({
          msg: 'channel breaker open; queue paused',
          channel,
          ms: BREAKER_OPEN_MS,
        });
        await this.queues.get(sendQueue(channel)).rateLimit(BREAKER_OPEN_MS);
        throw Worker.RateLimitError();
      }
      throw error;
    }
  }
}
