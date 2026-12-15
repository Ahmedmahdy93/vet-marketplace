import type { ColumnType, Kysely } from 'kysely';
import type { DatabaseTransactionHost } from '../database/module-database.js';

type Json = ColumnType<unknown, string, string>;
type Timestamp = ColumnType<Date, Date | string, Date | string>;
type Generated<T> =
  T extends ColumnType<infer S, infer I, infer U>
    ? ColumnType<S, I | undefined, U>
    : ColumnType<T, T | undefined, T>;

/**
 * The idempotency table a module keeps when it owns a keyed operation (migration
 * `<module>/changes/*`, architecture doc "Idempotency"), typed as the generated
 * `database.types.ts` files type it. The app role may select, insert and delete.
 */
export interface IdempotencyTables {
  idempotencyKeys: {
    caller: string;
    operation: string;
    idempotencyKey: string;
    requestHash: string;
    responseStatus: number;
    /** `json`, so a replay sends the saved body as it was written. */
    responseBody: Json;
    createdAt: Generated<Timestamp>;
  };
}

/** The idempotency table of `schema`, inside the open transaction when there is one. */
export function idempotencyTablesOf(
  host: DatabaseTransactionHost,
  schema: string,
): Kysely<IdempotencyTables> {
  return host.tx.withSchema(schema);
}
