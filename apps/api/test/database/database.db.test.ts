import 'reflect-metadata';
import { Test, type TestingModule } from '@nestjs/testing';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DatabaseModule,
  DatabaseQueryError,
  type ModuleDatabase,
} from '../../src/shared/database/index.js';
import {
  createTestDatabase,
  OrdersProbe,
  OrdersProbeModule,
  type OutboxTables,
  PaymentsProbe,
  PaymentsProbeModule,
  type TestDatabase,
} from './support.js';

/** Any RFC 9562 UUID: PostgreSQL 18 gives a v7, the local PostgreSQL 16 stand-in a v4. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('database module', () => {
  let testDb: TestDatabase;
  let app: TestingModule;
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
    orders = app.get(OrdersProbe).db;
    payments = app.get(PaymentsProbe).db;
  });

  afterAll(async () => {
    await app.close();
    await testDb.drop();
  });

  it('connects as app with the API timeouts from the architecture doc', async () => {
    const { rows } = await sql<{
      user: string;
      statementTimeout: string;
      lockTimeout: string;
      idleTimeout: string;
      applicationName: string;
      database: string;
    }>`
      select current_user as "user",
             current_setting('statement_timeout') as "statementTimeout",
             current_setting('lock_timeout') as "lockTimeout",
             current_setting('idle_in_transaction_session_timeout') as "idleTimeout",
             current_setting('application_name') as "applicationName",
             current_database() as "database"
    `.execute(orders.query);
    expect(rows[0]).toEqual({
      user: 'app',
      statementTimeout: '5s',
      lockTimeout: '2s',
      idleTimeout: '10s',
      applicationName: 'api',
      database: testDb.name,
    });
  });

  it('gives each business module a handle of its own schema', () => {
    expect(orders.schema).toBe('orders');
    expect(payments.schema).toBe('payments');
  });

  it('reads and writes a module table with camelCase names, in its own schema only', async () => {
    const aggregateId = randomUUID();
    const payload = { order_number: 'A-1', lines: [{ sku_code: 'X1', qty: 2 }] };

    const inserted = await orders.query
      .insertInto('outboxEvents')
      .values({
        eventType: 'OrderPlaced',
        aggregateType: 'order',
        aggregateId,
        sequenceNumber: '1',
        payload,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    expect(inserted.id).toMatch(UUID);
    expect(inserted.aggregateId).toBe(aggregateId);
    expect(inserted.sequenceNumber).toBe('1');
    expect(inserted.schemaVersion).toBe(1);
    expect(inserted.occurredAt).toBeInstanceOf(Date);
    expect(inserted.publishedAt).toBeNull();
    // JSON comes back as stored: nested keys are not renamed.
    expect(inserted.payload).toEqual(payload);

    const inOrders = await sql<{ count: string }>`
      select count(*)::text as count from orders.outbox_events where aggregate_id = ${aggregateId}
    `.execute(orders.query);
    expect(inOrders.rows[0]?.count).toBe('1');

    const inPayments = await payments.query
      .selectFrom('outboxEvents')
      .selectAll()
      .where('aggregateId', '=', aggregateId)
      .execute();
    expect(inPayments).toEqual([]);
  });

  it('keeps numeric and bigint values as strings, never JavaScript numbers', async () => {
    const { rows } = await sql<{ amount: unknown; big: unknown; count: unknown }>`
      select 150.75::numeric(20,5) as amount,
             9007199254740993::bigint as big,
             count(*) as count
      from orders.outbox_events
    `.execute(orders.query);
    expect(rows[0]).toEqual({ amount: '150.75000', big: '9007199254740993', count: '1' });
  });

  it('reports a failed query without SQL text or values', async () => {
    const failed = orders.query
      .insertInto('outboxEvents')
      .values({
        eventType: 'x',
        aggregateType: 'order',
        aggregateId: 'not-a-uuid',
        sequenceNumber: '1',
        payload: {},
      })
      .execute();
    await expect(failed).rejects.toBeInstanceOf(DatabaseQueryError);
    const error = (await failed.catch((e: unknown) => e)) as DatabaseQueryError;
    expect(error.sqlState).toBe('22P02');
    expect(error.message).toBe('PostgreSQL 22P02');
    expect(error.message).not.toContain('not-a-uuid');
    // Outside production the driver's own error is attached for debugging.
    expect((error.cause as Error).message).toContain('not-a-uuid');
  });

  it('does not compile a query on a table the module does not own', () => {
    // @ts-expect-error only the module's own tables exist on its handle
    const query = orders.query.selectFrom('sellers');
    expect(query).toBeDefined();
  });
});
