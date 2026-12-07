import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { Selectable } from 'kysely';
import { setTimeout as sleep } from 'node:timers/promises';
import { MODULE_SCHEMAS } from '../database/module-schemas.js';
import type { DatabaseTransactionHost } from '../database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../database/unit-of-work.js';
import { Queues } from '../jobs/queues.js';
import { EVENTS_CONFIG, type EventsConfig } from './config.js';
import { consumerQueue, deliveryJobId, type DomainEvent, type EventActor } from './envelope.js';
import { type OutboxTables, outboxTablesOf } from './outbox-tables.js';
import { SubscriptionRegistry } from './subscription-registry.js';
import type { WorkContext } from '../context/work-context.js';

/** The longest the relay waits between ticks while Redis or the database keeps failing. */
const MAX_BACKOFF_MS = 30_000;

type OutboxRow = Selectable<OutboxTables['outboxEvents']>;

/**
 * Moves events from every module's outbox to BullMQ (architecture doc, "Modules and
 * boundaries"): one job per consumer, job id `<eventId>-<consumer>`, and `published_at` set
 * in the same transaction, so a crash between the two only repeats a delivery BullMQ then
 * drops as a duplicate. Rows are locked with SKIP LOCKED, so several workers share the work.
 * While Redis is down the queue refuses the jobs at once (no offline queue) and the events
 * wait in the outbox.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private loop: Promise<void> | undefined;
  private stopped = false;
  private wake: (() => void) | undefined;

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    @Inject(TransactionHost) private readonly host: DatabaseTransactionHost,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly queues: Queues,
    private readonly registry: SubscriptionRegistry,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.process === 'worker') this.start();
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  /** Runs ticks until `stop()`: at once after a full batch, after the interval when idle, backing off on errors. */
  start(): void {
    if (this.loop !== undefined) return;
    this.stopped = false;
    this.loop = this.run();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.wake?.();
    await this.loop;
    this.loop = undefined;
  }

  /** One pass over every module: returns how many events it published. Tests call it directly. */
  async relayOnce(): Promise<number> {
    let published = 0;
    for (const schema of MODULE_SCHEMAS) published += await this.relayModule(schema);
    return published;
  }

  private async relayModule(schema: string): Promise<number> {
    return this.uow.run(async () => {
      const rows = await outboxTablesOf(this.host, schema)
        .selectFrom('outboxEvents')
        .selectAll()
        .where('publishedAt', 'is', null)
        .orderBy('occurredAt')
        .orderBy('id')
        .limit(this.config.relayBatchSize)
        .forUpdate()
        .skipLocked()
        .execute();
      if (rows.length === 0) return 0;

      const jobsByConsumer = new Map<
        string,
        { name: string; data: DomainEvent; opts: { jobId: string } }[]
      >();
      for (const row of rows) {
        const event = toEvent(row);
        for (const consumer of this.registry.consumersOf(event.type)) {
          const jobs = jobsByConsumer.get(consumer) ?? [];
          jobs.push({
            name: event.type,
            data: event,
            opts: { jobId: deliveryJobId(event.id, consumer) },
          });
          jobsByConsumer.set(consumer, jobs);
        }
      }
      for (const [consumer, jobs] of jobsByConsumer) {
        await this.queues.get(consumerQueue(consumer)).addBulk(jobs);
      }
      await outboxTablesOf(this.host, schema)
        .updateTable('outboxEvents')
        .set({ publishedAt: new Date() })
        .where(
          'id',
          'in',
          rows.map((row) => row.id),
        )
        .execute();
      this.logger.log({
        msg: 'events published',
        module: schema,
        events: rows.length,
        jobs: [...jobsByConsumer.values()].reduce((sum, jobs) => sum + jobs.length, 0),
      });
      return rows.length;
    });
  }

  private async run(): Promise<void> {
    // A method, not the field: TypeScript would otherwise narrow the field across the awaits.
    const stopped = (): boolean => this.stopped;
    let backoff = this.config.relayIntervalMs;
    while (!stopped()) {
      let delay = this.config.relayIntervalMs;
      try {
        const published = await this.relayOnce();
        backoff = this.config.relayIntervalMs;
        if (published >= this.config.relayBatchSize) delay = 0;
      } catch (error) {
        this.logger.warn({ msg: 'outbox relay tick failed', err: error, retryInMs: backoff });
        delay = backoff;
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      }
      if (stopped()) break;
      await this.pause(delay);
    }
  }

  private pause(ms: number): Promise<void> {
    if (ms === 0) return Promise.resolve();
    const controller = new AbortController();
    this.wake = () => {
      controller.abort();
    };
    return sleep(ms, undefined, { signal: controller.signal })
      .catch(() => undefined)
      .finally(() => {
        this.wake = undefined;
      });
  }
}

function toEvent(row: OutboxRow): DomainEvent {
  return {
    id: row.id,
    type: row.eventType,
    schemaVersion: row.schemaVersion,
    aggregateType: row.aggregateType,
    aggregateId: row.aggregateId,
    sequenceNumber: Number(row.sequenceNumber),
    payload: row.payload as Record<string, unknown>,
    actor: row.actor as EventActor | null,
    requestContext: row.requestContext as WorkContext | null,
    occurredAt: row.occurredAt.toISOString(),
  };
}
