import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import {
  type FeatureSwitch,
  type FeatureSwitchKey,
  isFeatureSwitchKey,
} from '../domain/feature-switch.js';
import type { FeatureSwitchesRepository } from '../application/ports.js';
import type { DB, FeatureSwitches } from './database.types.js';

function toSwitch(row: Selectable<FeatureSwitches>, key: FeatureSwitchKey): FeatureSwitch {
  return {
    key,
    id: row.id,
    enabled: row.enabled,
    description: row.description,
    version: Number(row.version),
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

export class KyselyFeatureSwitchesRepository implements FeatureSwitchesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  /** A row the code does not know yet (a newer changeset) is left out until the code catches up. */
  async all(): Promise<readonly FeatureSwitch[]> {
    const rows = await this.db.query
      .selectFrom('featureSwitches')
      .selectAll()
      .orderBy('key')
      .execute();
    return rows.flatMap((row) => (isFeatureSwitchKey(row.key) ? [toSwitch(row, row.key)] : []));
  }

  async find(key: FeatureSwitchKey): Promise<FeatureSwitch | undefined> {
    const row = await this.db.query
      .selectFrom('featureSwitches')
      .selectAll()
      .where('key', '=', key)
      .executeTakeFirst();
    return row === undefined ? undefined : toSwitch(row, key);
  }

  async set(
    key: FeatureSwitchKey,
    enabled: boolean,
    updatedBy: string,
    now: Date,
  ): Promise<FeatureSwitch> {
    const row = await this.db.query
      .updateTable('featureSwitches')
      .set({ enabled, version: sql`version + 1`, updatedAt: now, updatedBy })
      .where('key', '=', key)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toSwitch(row, key);
  }
}
