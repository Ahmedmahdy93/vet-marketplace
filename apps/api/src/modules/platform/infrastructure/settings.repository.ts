import { Percent } from '@vet/money';
import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { SettingsRepository } from '../application/ports.js';
import type { PlatformSettings, SettingsValues } from '../domain/settings.js';
import type { DB, Settings } from './database.types.js';

const ROW_ID = 1;

function toSettings(row: Selectable<Settings>): PlatformSettings {
  return {
    defaultCommissionPercent: Percent.of(row.defaultCommissionPercent),
    promoMonths: row.promoMonths,
    claimWindowDays: row.claimWindowDays,
    settlementGraceDays: row.settlementGraceDays,
    orderAcceptHours: row.orderAcceptHours,
    settlementDueDays: row.settlementDueDays,
    version: Number(row.version),
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

export class KyselySettingsRepository implements SettingsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  /** The row is reference data from a changeset; its absence means the migrations did not run. */
  async current(): Promise<PlatformSettings> {
    const row = await this.db.query
      .selectFrom('settings')
      .selectAll()
      .where('id', '=', ROW_ID)
      .executeTakeFirstOrThrow(() => new Error('platform.settings has no row: run the migrations'));
    return toSettings(row);
  }

  async update(
    values: SettingsValues,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<PlatformSettings | undefined> {
    const row = await this.db.query
      .updateTable('settings')
      .set({
        defaultCommissionPercent: values.defaultCommissionPercent.toJSON(),
        promoMonths: values.promoMonths,
        claimWindowDays: values.claimWindowDays,
        settlementGraceDays: values.settlementGraceDays,
        orderAcceptHours: values.orderAcceptHours,
        settlementDueDays: values.settlementDueDays,
        version: sql`version + 1`,
        updatedAt: now,
        updatedBy,
      })
      .where('id', '=', ROW_ID)
      .where('version', '=', String(expectedVersion))
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toSettings(row);
  }
}
