import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import type { DatabaseTransactionHost } from '../database/module-database.js';
import { isModuleSchema } from '../database/module-schemas.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../database/unit-of-work.js';
import { EVENTS_CONFIG, type EventsConfig } from '../events/index.js';
import { JobRunner } from '../jobs/index.js';
import { idempotencyTablesOf } from './idempotency-tables.js';
import { IDEMPOTENCY_KEY_LIFETIME_MS } from './module-idempotency.js';

/**
 * The worker's daily sweep of idempotency keys older than 24 hours, in every module schema that
 * keeps the table (architecture doc, "Idempotency"). Scheduled at 04:40 Cairo time.
 */
@Injectable()
export class IdempotencyCleanup implements OnApplicationBootstrap {
  static readonly QUEUE = 'idempotency.cleanup';
  private readonly logger = new Logger(IdempotencyCleanup.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    @Inject(TransactionHost) private readonly host: DatabaseTransactionHost,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: IdempotencyCleanup.QUEUE,
      process: async () => {
        await this.deleteExpired();
      },
    });
    await this.runner.schedule({
      queue: IdempotencyCleanup.QUEUE,
      id: 'delete-expired-keys',
      pattern: '40 4 * * *',
    });
  }

  /** Deletes the keys saved before `now` minus 24 hours; answers the count per schema. */
  async deleteExpired(now: Date = new Date()): Promise<Record<string, number>> {
    const cutoff = new Date(now.getTime() - IDEMPOTENCY_KEY_LIFETIME_MS);
    const deleted: Record<string, number> = {};
    for (const schema of await this.schemasWithKeys()) {
      deleted[schema] = await this.uow.run(async () => {
        const result = await idempotencyTablesOf(this.host, schema)
          .deleteFrom('idempotencyKeys')
          .where('createdAt', '<', cutoff)
          .executeTakeFirst();
        return Number(result.numDeletedRows);
      });
    }
    this.logger.log({ msg: 'deleted expired idempotency keys', ...deleted });
    return deleted;
  }

  private async schemasWithKeys(): Promise<string[]> {
    const { rows } = await sql<{
      schema: string;
    }>`select table_schema as schema from information_schema.tables where table_name = 'idempotency_keys' order by 1`.execute(
      this.host.tx,
    );
    return rows.map((row) => row.schema).filter(isModuleSchema);
  }
}
