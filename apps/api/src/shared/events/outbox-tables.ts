import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterKysely } from '@nestjs-cls/transactional-adapter-kysely';
import type { ColumnType, Kysely } from 'kysely';

/** As kysely-codegen writes it: a generated column stays a column type, with an optional insert value. */
type Generated<T> =
  T extends ColumnType<infer S, infer I, infer U>
    ? ColumnType<S, I | undefined, U>
    : ColumnType<T, T | undefined, T>;
type Int8 = ColumnType<string, bigint | number | string, bigint | number | string>;
type Json = ColumnType<unknown, unknown, unknown>;
type Timestamp = ColumnType<Date, Date | string, Date | string>;

/**
 * The two tables every module schema owns (migration `<module>/changes/*_outbox.sql`), typed as
 * the generated `database.types.ts` files type them. The app role may insert into both, select
 * from both, and update only `published_at`.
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

/** The outbox tables of `schema`, inside the open transaction when there is one. */
export function outboxTablesOf(
  host: TransactionHost<TransactionalAdapterKysely<unknown>>,
  schema: string,
): Kysely<OutboxTables> {
  return host.tx.withSchema(schema);
}
