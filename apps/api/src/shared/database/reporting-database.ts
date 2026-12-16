import { Logger } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { Database } from './connection.js';
import { classifyDatabaseError, sqlStateOf } from './database-errors.js';
import { DatabaseUnavailableError } from './unit-of-work.js';

/** Injection token of the Kysely instance on the reporting connection (the replica in production). */
export const REPORTING_DATABASE = Symbol('ReportingDatabase');

/**
 * A module's read-only view of its own schema on the reporting connection (architecture doc,
 * "Analytics": reports read the replica in production, the primary elsewhere). Reads run outside
 * the unit of work, one statement each, since a replica takes no writes and a report needs no
 * transaction.
 *
 * A replica cancels a query whose rows its recovery is about to remove (a recovery conflict,
 * SQLSTATE 40001), so a cancelled read runs once more; a second failure, a statement timeout or an
 * unreachable database ends as 503 `common.service_unavailable` with Retry-After, as in the unit
 * of work. Any other error is the caller's.
 */
export class ReportingDatabase<DB> {
  private readonly logger = new Logger('ReportingDatabase');

  constructor(
    private readonly database: Database,
    /** The schema, which is also the module's folder name. */
    readonly schema: string,
  ) {}

  async read<T>(work: (query: Kysely<DB>) => Promise<T>): Promise<T> {
    const query = this.database.withSchema(this.schema) as unknown as Kysely<DB>;
    for (let attempt = 1; ; attempt++) {
      try {
        return await work(query);
      } catch (error) {
        const kind = classifyDatabaseError(error);
        if (kind === 'other') throw error;
        const sqlState = sqlStateOf(error);
        if (kind === 'rerun' && attempt === 1) {
          this.logger.warn({ msg: 'Report read cancelled; reading once more', sqlState });
          continue;
        }
        throw new DatabaseUnavailableError(error, attempt, sqlState);
      }
    }
  }
}
