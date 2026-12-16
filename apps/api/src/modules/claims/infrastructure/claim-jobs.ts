import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner } from '../../../shared/jobs/index.js';
import { ClaimClosing } from '../application/claim-closing.js';

/**
 * The worker's claim clock: every 15 minutes the store's answers the buyer did not dispute in time
 * stand and their claims close. One job runs at a time; until it does, reads already show such a
 * claim as closed.
 */
@Injectable()
export class ClaimJobs implements OnApplicationBootstrap {
  static readonly CLOSE_QUEUE = 'claims.close';
  private readonly logger = new Logger(ClaimJobs.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly closing: ClaimClosing,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: ClaimJobs.CLOSE_QUEUE,
      concurrency: 1,
      process: async () => {
        const closed = await this.closing.closeStanding();
        this.logger.log({ msg: 'closed claims whose answer stood', closed });
      },
    });
    await this.runner.schedule({
      queue: ClaimJobs.CLOSE_QUEUE,
      id: 'close-claims',
      pattern: '10-59/15 * * * *',
    });
  }
}
