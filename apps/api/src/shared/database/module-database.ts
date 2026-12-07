import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterKysely } from '@nestjs-cls/transactional-adapter-kysely';
import type { Kysely } from 'kysely';

/** The transaction context shared by every module: the open transaction of this request or job, if any. */
export type DatabaseTransactionHost = TransactionHost<TransactionalAdapterKysely<unknown>>;

/**
 * A module's typed view of the one database connection, fixed to the module's own schema. `DB` is
 * the module's generated `infrastructure/database.types.ts`, so only its tables exist here. Table
 * names need no schema prefix: `query.selectFrom('outboxEvents')` reads `<schema>.outbox_events`.
 */
export class ModuleDatabase<DB> {
  constructor(
    private readonly host: DatabaseTransactionHost,
    /** The schema, which is also the module's folder name. */
    readonly schema: string,
  ) {}

  /**
   * The query builder: inside the unit of work's open transaction when there is one, otherwise on
   * the pool. Read on every use, never cached, since the transaction differs from call to call.
   */
  get query(): Kysely<DB> {
    return this.host.tx.withSchema(this.schema) as unknown as Kysely<DB>;
  }
}
