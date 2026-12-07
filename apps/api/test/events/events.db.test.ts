import { Inject, Injectable, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { type Job, UnrecoverableError } from 'bullmq';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CurrentContext,
  type WorkContext,
  WorkContextModule,
} from '../../src/shared/context/index.js';
import { DatabaseModule, UNIT_OF_WORK, type UnitOfWork } from '../../src/shared/database/index.js';
import {
  consumerQueue,
  deliveryJobId,
  type DomainEvent,
  EventConsumers,
  type EventHandler,
  EventsModule,
  ModuleOutbox,
  OutboxRelay,
  Subscribes,
  SubscriptionRegistry,
  TransientPublisher,
} from '../../src/shared/events/index.js';
import { uuidv7 } from '../../src/shared/ids/uuidv7.js';
import { JobRunner, JobsModule, Queues } from '../../src/shared/jobs/index.js';
import { LoggingModule } from '../../src/shared/logging/index.js';
import { Logger } from 'nestjs-pino';
import {
  ERROR_REPORTER,
  type ErrorReportContext,
  type ErrorReporter,
  SentryModule,
} from '../../src/shared/sentry/index.js';
import {
  createTestDatabase,
  OrdersProbe,
  PaymentsProbe,
  type TestDatabase,
} from '../database/support.js';

/** Stands in for the orders module's use case: the change and its event in one transaction. */
@Injectable()
class PlaceOrder {
  constructor(
    readonly outbox: ModuleOutbox,
    @Inject(UNIT_OF_WORK) readonly uow: UnitOfWork,
  ) {}

  run(orderId: string, sequenceNumber = 1): Promise<string> {
    return this.uow.run(() =>
      this.outbox.publish({
        type: 'orders.OrderPlaced',
        aggregateType: 'order',
        aggregateId: orderId,
        sequenceNumber,
        payload: { orderId, total: '150.75' },
      }),
    );
  }
}

@Module({
  imports: [DatabaseModule.forModule('orders'), EventsModule.forModule('orders')],
  providers: [PlaceOrder, OrdersProbe],
  exports: [PlaceOrder, OrdersProbe],
})
class OrdersTestModule {}

/** Stands in for a payments handler: records what it saw, and fails on request. */
@Injectable()
@Subscribes({ consumer: 'payments', events: ['orders.OrderPlaced'] })
class OpenPaymentForOrder implements EventHandler {
  readonly received: DomainEvent[] = [];
  readonly contexts: (WorkContext | undefined)[] = [];
  failuresLeft = 0;

  constructor(private readonly context: CurrentContext) {}

  async handle(event: DomainEvent): Promise<void> {
    this.contexts.push(this.context.get());
    if (this.failuresLeft > 0) {
      this.failuresLeft -= 1;
      throw new Error('payments is having a moment');
    }
    this.received.push(event);
    await Promise.resolve();
  }
}

@Module({
  imports: [DatabaseModule.forModule('payments')],
  providers: [OpenPaymentForOrder, PaymentsProbe],
  exports: [OpenPaymentForOrder, PaymentsProbe],
})
class PaymentsTestModule {}

/** Analytics archives every event. */
@Injectable()
@Subscribes({ consumer: 'analytics', events: '*' })
class ArchiveEvent implements EventHandler {
  readonly received: DomainEvent[] = [];

  async handle(event: DomainEvent): Promise<void> {
    this.received.push(event);
    await Promise.resolve();
  }
}

@Module({ providers: [ArchiveEvent], exports: [ArchiveEvent] })
class AnalyticsTestModule {}

class RecordingReporter implements ErrorReporter {
  readonly reports: { error: unknown; context: ErrorReportContext }[] = [];

  report(error: unknown, context: ErrorReportContext = {}): void {
    this.reports.push({ error, context });
  }

  async close(): Promise<void> {
    await Promise.resolve();
  }
}

async function until(
  condition: () => boolean,
  what: string,
  timeoutMs = 10_000,
  poll: () => Promise<void> = () => Promise.resolve(),
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  await poll();
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await sleep(25);
    await poll();
  }
}

async function jobState(queues: Queues, queue: string, jobId: string): Promise<string> {
  const job = await queues.get(queue).getJob(jobId);
  return job === undefined ? 'missing' : job.getState();
}

describe('events: outbox, relay and consumers', () => {
  const prefix = `vet-test-${randomBytes(3).toString('hex')}`;
  const reporter = new RecordingReporter();
  let database: TestDatabase;
  let app: TestingModule;
  let placeOrder: PlaceOrder;
  let orders: OrdersProbe;
  let payments: PaymentsProbe;
  let paymentsHandler: OpenPaymentForOrder;
  let analyticsHandler: ArchiveEvent;
  let queues: Queues;
  let context: CurrentContext;

  beforeAll(async () => {
    database = await createTestDatabase();
    app = await Test.createTestingModule({
      imports: [
        LoggingModule.forRoot({ process: 'worker' }),
        SentryModule.forRoot({ process: 'worker' }),
        WorkContextModule,
        DatabaseModule.forRoot({ connection: 'worker' }),
        JobsModule.forRoot({
          prefix,
          // Retries in tens of milliseconds instead of minutes.
          defaultJobOptions: { attempts: 3, backoff: { type: 'fixed', delay: 50 } },
        }),
        EventsModule.forRoot({ process: 'worker', relayIntervalMs: 50 }),
        OrdersTestModule,
        PaymentsTestModule,
        AnalyticsTestModule,
      ],
    })
      .overrideProvider(ERROR_REPORTER)
      .useValue(reporter)
      .compile();
    app.useLogger(app.get(Logger));
    await app.init();
    placeOrder = app.get(PlaceOrder);
    orders = app.get(OrdersProbe);
    payments = app.get(PaymentsProbe);
    paymentsHandler = app.get(OpenPaymentForOrder);
    analyticsHandler = app.get(ArchiveEvent);
    queues = app.get(Queues);
    context = app.get(CurrentContext);
  });

  afterAll(async () => {
    for (const name of [consumerQueue('payments'), consumerQueue('analytics'), 'probe.tick']) {
      await queues.get(name).obliterate({ force: true });
    }
    await app.close();
    await database.drop();
  });

  const outboxRow = (id: string) =>
    orders.db.query
      .selectFrom('outboxEvents')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow();

  const processedRows = (id: string) =>
    payments.db.query.selectFrom('processedEvents').selectAll().where('eventId', '=', id).execute();

  it('finds the handlers and their consumers', () => {
    const registry = app.get(SubscriptionRegistry);
    expect(registry.consumers().sort()).toEqual(['analytics', 'payments']);
    expect(registry.consumersOf('orders.OrderPlaced').sort()).toEqual(['analytics', 'payments']);
    expect(registry.consumersOf('search.SearchPerformed')).toEqual(['analytics']);
    expect(registry.handlersFor('payments', 'orders.OrderPlaced')).toEqual([paymentsHandler]);
  });

  it('publishes an outbox row in the change transaction, with the current request context', async () => {
    const orderId = uuidv7();
    const requestContext: WorkContext = { requestId: uuidv7(), language: 'en' };
    const id = await context.run(requestContext, () => placeOrder.run(orderId));

    const row = await outboxRow(id);
    expect(row.eventType).toBe('orders.OrderPlaced');
    expect(row.aggregateType).toBe('order');
    expect(row.aggregateId).toBe(orderId);
    expect(row.sequenceNumber).toBe('1');
    expect(row.schemaVersion).toBe(1);
    expect(row.payload).toEqual({ orderId, total: '150.75' });
    expect(row.actor).toBeNull();
    expect(row.requestContext).toEqual(requestContext);

    // The worker's relay picks it up and the payments handler runs with that request's context.
    await until(
      () => paymentsHandler.received.some((event) => event.id === id),
      'the payments handler',
    );
    expect((await outboxRow(id)).publishedAt).not.toBeNull();
    const delivered = paymentsHandler.received.find((event) => event.id === id);
    expect(delivered).toMatchObject({
      type: 'orders.OrderPlaced',
      schemaVersion: 1,
      aggregateType: 'order',
      aggregateId: orderId,
      sequenceNumber: 1,
      payload: { orderId, total: '150.75' },
      actor: null,
      requestContext,
    });
    expect(delivered?.occurredAt).toBe(row.occurredAt.toISOString());
    expect(paymentsHandler.contexts.at(-1)).toEqual(requestContext);
    expect(await processedRows(id)).toHaveLength(1);
    await until(
      () => analyticsHandler.received.some((event) => event.id === id),
      'the analytics handler',
    );
    expect(await jobState(queues, consumerQueue('payments'), deliveryJobId(id, 'payments'))).toBe(
      'completed',
    );
  });

  it('refuses an event outside a transaction, and another module’s event type', async () => {
    const outbox = app.get(PlaceOrder).outbox;
    const input = {
      type: 'orders.OrderPlaced',
      aggregateType: 'order',
      aggregateId: uuidv7(),
      sequenceNumber: 1,
      payload: {},
    };
    await expect(outbox.publish(input)).rejects.toThrow('inside UnitOfWork.run()');
    const uow = app.get<UnitOfWork>(UNIT_OF_WORK);
    await expect(
      uow.run(() => outbox.publish({ ...input, type: 'payments.PaymentReceived' })),
    ).rejects.toThrow('not an event of the orders module');
    await expect(uow.run(() => outbox.publish({ ...input, type: 'OrderPlaced' }))).rejects.toThrow(
      'not an event of the orders module',
    );
  });

  it('leaves no event when the unit of work rolls back', async () => {
    const orderId = uuidv7();
    const uow = app.get<UnitOfWork>(UNIT_OF_WORK);
    await expect(
      uow.run(async () => {
        await placeOrder.outbox.publish({
          type: 'orders.OrderPlaced',
          aggregateType: 'order',
          aggregateId: orderId,
          sequenceNumber: 1,
          payload: { orderId },
        });
        throw new Error('the order failed after all');
      }),
    ).rejects.toThrow('the order failed after all');
    const rows = await orders.db.query
      .selectFrom('outboxEvents')
      .select('id')
      .where('aggregateId', '=', orderId)
      .execute();
    expect(rows).toHaveLength(0);
  });

  it('does nothing on a redelivery', async () => {
    const id = await placeOrder.run(uuidv7());
    await until(() => paymentsHandler.received.some((event) => event.id === id), 'first delivery');
    const first = await queues.get(consumerQueue('payments')).getJob(deliveryJobId(id, 'payments'));
    expect(first).toBeDefined();

    const again = `${deliveryJobId(id, 'payments')}-again`;
    await queues
      .get(consumerQueue('payments'))
      .add('orders.OrderPlaced', first?.data, { jobId: again });
    let state = 'missing';
    await until(
      () => state === 'completed',
      'the redelivery',
      10_000,
      async () => {
        state = await jobState(queues, consumerQueue('payments'), again);
      },
    );
    expect(paymentsHandler.received.filter((event) => event.id === id)).toHaveLength(1);
    expect(await processedRows(id)).toHaveLength(1);
  });

  it('retries a failed handler, and the failed attempt leaves no processed_events row', async () => {
    paymentsHandler.failuresLeft = 1;
    const id = await placeOrder.run(uuidv7());
    await until(() => paymentsHandler.received.some((event) => event.id === id), 'the retry');
    expect(paymentsHandler.failuresLeft).toBe(0);
    expect(await processedRows(id)).toHaveLength(1);
    const job = await queues.get(consumerQueue('payments')).getJob(deliveryJobId(id, 'payments'));
    expect(job?.attemptsMade).toBe(2);
    expect(reporter.reports).toHaveLength(0);
  });

  it('fails for good on job data that is not an event, and reports it', async () => {
    const queue = queues.get(consumerQueue('payments'));
    await queue.add('garbage', { not: 'an event' }, { jobId: 'garbage-1' });
    await until(() => reporter.reports.length > 0, 'the report');
    const job = (await queue.getJob('garbage-1')) as Job;
    expect(await job.getState()).toBe('failed');
    expect(job.attemptsMade).toBe(1);
    expect(job.failedReason).toContain('is not an event');
    expect(reporter.reports[0]?.error).toBeInstanceOf(UnrecoverableError);
    expect(reporter.reports[0]?.context).toEqual({ kind: 'job' });
  });

  it('publishes a transient event straight to its consumers', async () => {
    const transient = app.get(TransientPublisher);
    const requestContext: WorkContext = { requestId: uuidv7(), language: 'ar' };
    const id = await context.run(requestContext, () =>
      transient.publish({
        type: 'search.SearchPerformed',
        aggregateType: 'search',
        aggregateId: uuidv7(),
        payload: { term: 'amoxicillin', results: 12 },
      }),
    );
    expect(id).toBeDefined();
    await until(() => analyticsHandler.received.some((event) => event.id === id), 'analytics');
    expect(analyticsHandler.received.find((event) => event.id === id)).toMatchObject({
      type: 'search.SearchPerformed',
      sequenceNumber: 0,
      requestContext,
    });
    // Payments has no handler for it, so no job was made for payments.
    expect(
      await jobState(queues, consumerQueue('payments'), deliveryJobId(id ?? '', 'payments')),
    ).toBe('missing');
  });

  it('runs a scheduled job on its interval', async () => {
    const runner = app.get(JobRunner);
    let ticks = 0;
    runner.start({
      queue: 'probe.tick',
      process: async () => {
        ticks += 1;
        await Promise.resolve();
      },
    });
    await runner.schedule({ queue: 'probe.tick', id: 'tick', every: 100 });
    await until(() => ticks >= 2, 'two ticks');
  });

  it('relays nothing once every event is published', async () => {
    const relay = app.get(OutboxRelay);
    await relay.stop();
    expect(await relay.relayOnce()).toBe(0);
    relay.start();
    // Starting the consumers twice is harmless.
    app.get(EventConsumers).start();
  });
});
