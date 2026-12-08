import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { type Job, UnrecoverableError } from 'bullmq';
import { CurrentContext } from '../context/work-context.js';
import type { DatabaseTransactionHost } from '../database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../database/unit-of-work.js';
import { JobRunner } from '../jobs/job-runner.js';
import { EVENTS_CONFIG, type EventsConfig } from './config.js';
import { consumerQueue, type DomainEvent, DomainEventSchema } from './envelope.js';
import { outboxTablesOf } from './outbox-tables.js';
import { SubscriptionRegistry } from './subscription-registry.js';

/**
 * Runs the handlers in the worker: one queue per consumer, each delivery in one transaction
 * with the consumer's `processed_events` row, so the second delivery of an event is a no-op.
 * Job data that is not an event, or an event nobody handles, fails for good.
 */
@Injectable()
export class EventConsumers implements OnApplicationBootstrap {
  private readonly logger = new Logger(EventConsumers.name);
  private started = false;

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    @Inject(TransactionHost) private readonly host: DatabaseTransactionHost,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly runner: JobRunner,
    private readonly registry: SubscriptionRegistry,
    private readonly context: CurrentContext,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.process === 'worker') this.start();
  }

  /** Starts one worker per consumer with handlers. Idempotent. */
  start(): void {
    if (this.started) return;
    this.started = true;
    for (const consumer of this.registry.consumers()) {
      this.runner.start({
        queue: consumerQueue(consumer),
        process: (job) => this.process(consumer, job),
      });
    }
  }

  async process(consumer: string, job: Job): Promise<void> {
    const parsed = DomainEventSchema.safeParse(job.data);
    if (!parsed.success) {
      throw new UnrecoverableError(
        `Job ${job.id ?? '?'} of ${consumerQueue(consumer)} is not an event: ${parsed.error.issues
          .map((issue) => `${issue.path.join('.')} ${issue.message}`)
          .join('; ')}`,
      );
    }
    const event = parsed.data;
    const handlers = this.registry.handlersFor(consumer, event.type);
    if (handlers.length === 0) {
      throw new UnrecoverableError(`${consumer} has no handler for ${event.type}`);
    }
    const work = (): Promise<void> => this.handle(consumer, event, handlers);
    await (event.requestContext === null ? work() : this.context.run(event.requestContext, work));
  }

  private async handle(
    consumer: string,
    event: DomainEvent,
    handlers: readonly { handle(event: DomainEvent): Promise<void> }[],
  ): Promise<void> {
    await this.uow.run(async () => {
      const claimed = await outboxTablesOf(this.host, consumer)
        .insertInto('processedEvents')
        .values({ eventId: event.id, consumer })
        .onConflict((conflict) => conflict.doNothing())
        .returning('eventId')
        .executeTakeFirst();
      if (claimed === undefined) {
        this.logger.log({
          msg: 'event already processed',
          consumer,
          eventId: event.id,
          type: event.type,
        });
        return;
      }
      for (const handler of handlers) await handler.handle(event);
    });
  }
}
