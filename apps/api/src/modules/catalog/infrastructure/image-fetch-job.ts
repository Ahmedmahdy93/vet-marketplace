import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner, Queues } from '../../../shared/jobs/index.js';
import { ImageFetches } from '../application/image-fetches.js';
import type { ImageFetchQueue } from '../application/ports.js';

interface ImageFetchJobData {
  readonly fetchIds: readonly string[];
  readonly requestContext: unknown;
}

/** Fetch rows per job: one import can queue thousands, and a job should end in minutes. */
const BATCH = 20;

/**
 * The image fetches as jobs: the import enqueues the rows it inserted once its transaction is
 * committed, the worker fetches them a few at a time (`application/image-fetches.ts`). A job
 * that fails on the network is retried by the queue's policy; a row already done is skipped.
 */
@Injectable()
export class ImageFetchJob implements OnApplicationBootstrap, ImageFetchQueue {
  static readonly QUEUE = 'catalog.image_fetch';
  private readonly logger = new Logger(ImageFetchJob.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly queues: Queues,
    private readonly fetches: ImageFetches,
    private readonly context: CurrentContext,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.process !== 'worker') return;
    this.runner.start<ImageFetchJobData>({
      queue: ImageFetchJob.QUEUE,
      concurrency: 2,
      process: async (job) => {
        const report = await this.fetches.process(job.data.fetchIds);
        this.logger.log({
          msg: 'product images fetched',
          count: job.data.fetchIds.length,
          ...report,
        });
      },
    });
  }

  async enqueue(fetchIds: readonly string[]): Promise<void> {
    const queue = this.queues.get(ImageFetchJob.QUEUE);
    const requestContext = this.context.get() ?? null;
    for (let at = 0; at < fetchIds.length; at += BATCH) {
      const data: ImageFetchJobData = { fetchIds: fetchIds.slice(at, at + BATCH), requestContext };
      await queue.add('fetch', data);
    }
  }
}
