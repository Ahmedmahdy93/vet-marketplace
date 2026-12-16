import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner } from '../../../shared/jobs/index.js';
import { QuoteExpiry } from '../application/quote-expiry.js';

/**
 * The worker's quote clock: every 15 minutes the quotes whose time ran out expire (a store that
 * did not answer by the request's deadline, a buyer that did not accept before the quote's end).
 * One job runs at a time; until it does, reads already show such a quote as expired.
 */
@Injectable()
export class QuoteJobs implements OnApplicationBootstrap {
  static readonly EXPIRE_QUEUE = 'quotes.expire';
  private readonly logger = new Logger(QuoteJobs.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly expiry: QuoteExpiry,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: QuoteJobs.EXPIRE_QUEUE,
      concurrency: 1,
      process: async () => {
        const expired = await this.expiry.expireDue();
        this.logger.log({ msg: 'expired quotes past their time', expired });
      },
    });
    await this.runner.schedule({
      queue: QuoteJobs.EXPIRE_QUEUE,
      id: 'expire-quotes',
      pattern: '5-59/15 * * * *',
    });
  }
}
