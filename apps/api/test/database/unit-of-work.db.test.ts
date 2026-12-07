import 'reflect-metadata';
import { TransactionHost } from '@nestjs-cls/transactional';
import { Test, type TestingModule } from '@nestjs/testing';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DatabaseModule,
  DatabaseQueryError,
  type DatabaseTransactionHost,
  DatabaseUnavailableError,
  type ModuleDatabase,
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../src/shared/database/index.js';
import {
  createTestDatabase,
  deferred,
  Latch,
  OrdersProbe,
  OrdersProbeModule,
  type OutboxTables,
  PaymentsProbe,
  PaymentsProbeModule,
  type TestDatabase,
} from './support.js';

describe('unit of work', () => {
  let testDb: TestDatabase;
  let app: TestingModule;
  let uow: UnitOfWork;
  let host: DatabaseTransactionHost;
  let orders: ModuleDatabase<OutboxTables>;
  let payments: ModuleDatabase<OutboxTables>;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    app = await Test.createTestingModule({
      imports: [
        DatabaseModule.forRoot({ connection: 'api' }),
        OrdersProbeModule,
        PaymentsProbeModule,
      ],
    }).compile();
    await app.init();
    uow = app.get<UnitOfWork>(UNIT_OF_WORK);
    host = app.get<DatabaseTransactionHost>(TransactionHost);
    orders = app.get(OrdersProbe).db;
    payments = app.get(PaymentsProbe).db;
  });

  afterAll(async () => {
    await app.close();
    await testDb.drop();
  });

  const insert = (db: ModuleDatabase<OutboxTables>, aggregateId: string, sequence: number) =>
    db.query
      .insertInto('outboxEvents')
      .values({
        eventType: 'OrderPlaced',
        aggregateType: 'order',
        aggregateId,
        sequenceNumber: String(sequence),
        payload: {},
      })
      .execute();

  // published_at is the one column the app role may update on an outbox row.
  const touch = (aggregateId: string) =>
    orders.query
      .updateTable('outboxEvents')
      .set({ publishedAt: new Date() })
      .where('aggregateId', '=', aggregateId)
      .execute();

  /** The DatabaseUnavailableError a unit of work ended with. */
  async function unavailableError(run: Promise<unknown>): Promise<DatabaseUnavailableError> {
    try {
      await run;
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) return error;
      throw error;
    }
    throw new Error('expected the unit of work to fail');
  }

  async function count(db: ModuleDatabase<OutboxTables>, aggregateId: string): Promise<number> {
    const row = await db.query
      .selectFrom('outboxEvents')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('aggregateId', '=', aggregateId)
      .executeTakeFirstOrThrow();
    return Number.parseInt(row.n, 10);
  }

  it('commits when the work returns', async () => {
    const id = randomUUID();
    const result = await uow.run(async () => {
      await insert(orders, id, 1);
      await insert(orders, id, 2);
      return 'done';
    });
    expect(result).toBe('done');
    expect(await count(orders, id)).toBe(2);
  });

  it('rolls back every module write when the work throws, nested calls included', async () => {
    const id = randomUUID();
    await expect(
      uow.run(async () => {
        await insert(orders, id, 1);
        // Another module's use case, called inside this one, joins the same transaction.
        await uow.run(async () => {
          expect(host.isTransactionActive()).toBe(true);
          await insert(payments, id, 1);
        });
        expect(await count(orders, id)).toBe(1);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(host.isTransactionActive()).toBe(false);
    expect(await count(orders, id)).toBe(0);
    expect(await count(payments, id)).toBe(0);
  });

  it('keeps the rows of a requires_new transaction when the outer work rolls back', async () => {
    const id = randomUUID();
    await expect(
      uow.run(async () => {
        await insert(orders, id, 1);
        await uow.run(
          async () => {
            await insert(payments, id, 1);
          },
          { propagation: 'requires_new' },
        );
        // The outer transaction is still the one at work after the inner one ends.
        await insert(orders, id, 2);
        expect(await count(orders, id)).toBe(2);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await count(orders, id)).toBe(0);
    expect(await count(payments, id)).toBe(1);
  });

  it('reruns the work after a serialization failure', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const bothHaveRead = new Latch(2);
    let attempts = 0;
    // Write skew: each transaction reads the other's aggregate, then writes its own.
    const run = (mine: string, theirs: string) =>
      uow.run(
        async () => {
          attempts += 1;
          await orders.query
            .selectFrom('outboxEvents')
            .selectAll()
            .where('aggregateId', '=', theirs)
            .execute();
          await bothHaveRead.arrive();
          await insert(orders, mine, 1);
        },
        { isolation: 'serializable' },
      );
    await Promise.all([run(a, b), run(b, a)]);
    expect(attempts).toBeGreaterThanOrEqual(3);
    expect(await count(orders, a)).toBe(1);
    expect(await count(orders, b)).toBe(1);
  });

  it('reruns the work after a deadlock', async () => {
    const a = randomUUID();
    const b = randomUUID();
    await insert(orders, a, 1);
    await insert(orders, b, 1);
    const bothHoldOne = new Latch(2);
    let attempts = 0;
    const run = (first: string, second: string) =>
      uow.run(async () => {
        attempts += 1;
        await touch(first);
        await bothHoldOne.arrive();
        await touch(second);
      });
    await Promise.all([run(a, b), run(b, a)]);
    expect(attempts).toBeGreaterThanOrEqual(3);
    const rows = await orders.query
      .selectFrom('outboxEvents')
      .select('publishedAt')
      .where('aggregateId', 'in', [a, b])
      .execute();
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('reruns the work after a lock timeout', async () => {
    const id = randomUUID();
    await insert(orders, id, 1);
    const locked = deferred();
    const release = deferred();
    const holder = uow.run(async () => {
      await touch(id);
      locked.resolve();
      await release.promise;
    });
    await locked.promise;

    let attempts = 0;
    await uow.run(async () => {
      attempts += 1;
      await sql`set local lock_timeout = '50ms'`.execute(orders.query);
      if (attempts === 2) {
        release.resolve();
        await holder;
      }
      await touch(id);
    });
    expect(attempts).toBe(2);
  });

  it('gives up after three reruns with 503 common.service_unavailable', async () => {
    const id = randomUUID();
    await insert(orders, id, 1);
    const locked = deferred();
    const release = deferred();
    const holder = uow.run(async () => {
      await touch(id);
      locked.resolve();
      await release.promise;
    });
    await locked.promise;

    let attempts = 0;
    const failed = uow.run(async () => {
      attempts += 1;
      await sql`set local lock_timeout = '50ms'`.execute(orders.query);
      await touch(id);
    });
    const error = await unavailableError(failed);
    release.resolve();
    await holder;

    expect(attempts).toBe(4);
    expect(error.attempts).toBe(4);
    expect(error.sqlState).toBe('55P03');
    expect(error.code).toBe('common.service_unavailable');
    expect(error.params).toEqual({ retryAfterSeconds: 2 });
    expect(error.cause).toBeInstanceOf(Error);
  });

  it('turns a statement timeout into 503 at once, without a rerun', async () => {
    let attempts = 0;
    const failed = uow.run(async () => {
      attempts += 1;
      await sql`set local statement_timeout = '50ms'`.execute(orders.query);
      await sql`select pg_sleep(1)`.execute(orders.query);
    });
    const error = await unavailableError(failed);
    expect(attempts).toBe(1);
    expect(error.sqlState).toBe('57014');
    expect(host.isTransactionActive()).toBe(false);
  });

  it('passes any other database error through unchanged', async () => {
    const id = randomUUID();
    let attempts = 0;
    const failed = uow.run(async () => {
      attempts += 1;
      await insert(orders, id, 1);
      await insert(orders, id, 1);
    });
    await expect(failed).rejects.toMatchObject({ code: '23505' });
    await expect(failed).rejects.not.toBeInstanceOf(DatabaseUnavailableError);
    expect(attempts).toBe(1);
    expect(await count(orders, id)).toBe(0);

    // What the log would see: the SQLSTATE, table and constraint, never the row's values.
    const error = await failed.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatabaseQueryError);
    expect(error).toMatchObject({
      sqlState: '23505',
      schema: 'orders',
      table: 'outbox_events',
      constraint: 'outbox_events_aggregate_sequence_key',
    });
    expect((error as Error).message).not.toContain(id);
    expect(error).not.toHaveProperty('detail');
  });

  it('answers 503 when PostgreSQL cannot be reached', async () => {
    const port = process.env.DB_PORT;
    process.env.DB_PORT = '1';
    try {
      const unreachable = await Test.createTestingModule({
        imports: [DatabaseModule.forRoot({ connection: 'api' }), OrdersProbeModule],
      }).compile();
      const db = unreachable.get(OrdersProbe).db;
      const failed = unreachable.get<UnitOfWork>(UNIT_OF_WORK).run(async () => {
        await insert(db, randomUUID(), 1);
      });
      const error = await unavailableError(failed);
      expect(error.attempts).toBe(1);
      expect(error.sqlState).toBeUndefined();
      await unreachable.close();
    } finally {
      process.env.DB_PORT = port;
    }
  });
});
