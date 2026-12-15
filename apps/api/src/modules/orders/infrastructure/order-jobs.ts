import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner } from '../../../shared/jobs/index.js';
import { OrderDeadlines } from '../application/order-deadlines.js';

/**
 * The worker's clock-driven order jobs (architecture doc, "Order lifecycle"): every 15 minutes
 * the late orders are flagged, and every hour the delivered orders whose claim window ended are
 * closed. One job of each runs at a time.
 */
@Injectable()
export class OrderJobs implements OnApplicationBootstrap {
  static readonly OVERDUE_QUEUE = 'orders.overdue';
  static readonly CLOSE_QUEUE = 'orders.close';
  private readonly logger = new Logger(OrderJobs.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    private readonly deadlines: OrderDeadlines,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: OrderJobs.OVERDUE_QUEUE,
      concurrency: 1,
      process: async () => {
        const raised = await this.deadlines.flagOverdue();
        this.logger.log({ msg: 'flagged late orders', ...raised });
      },
    });
    this.runner.start({
      queue: OrderJobs.CLOSE_QUEUE,
      concurrency: 1,
      process: async () => {
        const closed = await this.deadlines.closeDue();
        this.logger.log({ msg: 'closed orders past the claim window', closed });
      },
    });
    await this.runner.schedule({
      queue: OrderJobs.OVERDUE_QUEUE,
      id: 'flag-late-orders',
      pattern: '*/15 * * * *',
    });
    await this.runner.schedule({
      queue: OrderJobs.CLOSE_QUEUE,
      id: 'close-delivered-orders',
      pattern: '35 * * * *',
    });
  }
}
