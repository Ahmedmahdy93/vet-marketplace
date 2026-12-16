import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner, Queues } from '../../../shared/jobs/index.js';
import type { RebuildQueue } from '../application/ports.js';
import { SearchRebuild } from '../application/rebuild.js';

/**
 * The rebuild as a job: `POST /v1/admin/search/rebuild` queues it, the worker runs one at a
 * time, and a second request while one waits is folded into it.
 */
@Injectable()
export class SearchRebuildJob implements OnApplicationBootstrap, RebuildQueue {
  static readonly QUEUE = 'search.rebuild';
  private readonly logger = new Logger(SearchRebuildJob.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly queues: Queues,
    private readonly rebuild: SearchRebuild,
    private readonly context: CurrentContext,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: SearchRebuildJob.QUEUE,
      concurrency: 1,
      process: async () => {
        const report = await this.rebuild.run();
        this.logger.log({ msg: 'search index rebuilt', ...report });
      },
    });
  }

  async enqueue(): Promise<void> {
    await this.queues
      .get(SearchRebuildJob.QUEUE)
      .add(
        'rebuild',
        { requestContext: this.context.get() ?? null },
        { deduplication: { id: SearchRebuildJob.QUEUE } },
      );
  }
}
