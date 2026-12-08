import { Inject, Injectable, Module } from '@nestjs/common';
import type { ColumnType, Generated } from 'kysely';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { DatabaseModule, ModuleDatabase } from '../../src/shared/database/index.js';

/** The master login, as the CI job and docker-compose define it (locally: DB_MASTER_* in .env). */
function masterConfig(): pg.ClientConfig {
  const env = process.env;
  return {
    host: env.DB_HOST ?? 'localhost',
    port: Number.parseInt(env.DB_PORT ?? '5432', 10),
    user: env.DB_MASTER_USER ?? 'vet',
    password: env.DB_MASTER_PASSWORD ?? 'vet',
    // Not the template itself: PostgreSQL refuses to copy a database that has other sessions.
    database: 'postgres',
  };
}

export interface TestDatabase {
  /** The copy's name. DB_NAME points at it until `drop()`. */
  readonly name: string;
  drop(): Promise<void>;
}

/**
 * Copies the migrated database (DB_NAME, the template) into a throwaway database and points
 * DB_NAME at it, so `DatabaseModule.forRoot` connects there as `app`. Tests then commit freely
 * and see the real schema, roles and grants. The copy is dropped at the end.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const template = process.env.DB_NAME ?? 'vet';
  const name = `${template}_test_${randomBytes(4).toString('hex')}`;
  const master = new pg.Client(masterConfig());
  await master.connect();
  try {
    await master.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
  } finally {
    await master.end();
  }
  process.env.DB_NAME = name;
  return {
    name,
    async drop() {
      process.env.DB_NAME = template;
      const client = new pg.Client(masterConfig());
      await client.connect();
      try {
        await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      } finally {
        await client.end();
      }
    },
  };
}

type Int8 = ColumnType<string, bigint | number | string, bigint | number | string>;
type Json = ColumnType<unknown, unknown, unknown>;
type Timestamp = ColumnType<Date, Date | string, Date | string>;

/**
 * The outbox tables every module owns, as the generated `database.types.ts` files type them.
 * Declared here because a test outside a module may not import the module's internals.
 */
export interface OutboxTables {
  outboxEvents: {
    id: Generated<string>;
    eventType: string;
    schemaVersion: Generated<number>;
    aggregateType: string;
    aggregateId: string;
    sequenceNumber: Int8;
    payload: Json;
    actor: Json | null;
    requestContext: Json | null;
    occurredAt: Generated<Timestamp>;
    publishedAt: Timestamp | null;
  };
  processedEvents: {
    eventId: string;
    consumer: string;
    processedAt: Generated<Timestamp>;
  };
}

/** Stands in for a module's repository: holds the handle that `DatabaseModule.forModule` gives the module. */
@Injectable()
export class OrdersProbe {
  constructor(@Inject(ModuleDatabase) readonly db: ModuleDatabase<OutboxTables>) {}
}

@Module({
  imports: [DatabaseModule.forModule('orders')],
  providers: [OrdersProbe],
  exports: [OrdersProbe],
})
export class OrdersProbeModule {}

@Injectable()
export class PaymentsProbe {
  constructor(@Inject(ModuleDatabase) readonly db: ModuleDatabase<OutboxTables>) {}
}

@Module({
  imports: [DatabaseModule.forModule('payments')],
  providers: [PaymentsProbe],
  exports: [PaymentsProbe],
})
export class PaymentsProbeModule {}

/** Lets a fixed number of concurrent transactions reach a point before any goes on; reruns pass straight through. */
export class Latch {
  private arrived = 0;
  private release: () => void = () => undefined;
  private readonly open = new Promise<void>((resolve) => {
    this.release = resolve;
  });

  constructor(private readonly size: number) {}

  arrive(): Promise<void> {
    this.arrived += 1;
    if (this.arrived >= this.size) this.release();
    return this.open;
  }
}

/** A promise with its resolve function in hand. */
export function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
