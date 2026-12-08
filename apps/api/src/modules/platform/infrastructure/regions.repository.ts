import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { RegionName } from '../domain/region.js';
import type { RegionsRepository } from '../application/ports.js';
import type { DB } from './database.types.js';

export class KyselyRegionsRepository implements RegionsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async listActive(language: string): Promise<readonly RegionName[]> {
    return this.db.query
      .selectFrom('regions')
      .innerJoin('regionTranslations', 'regionTranslations.regionCode', 'regions.code')
      .select(['regions.code', 'regionTranslations.name'])
      .where('regions.isActive', '=', true)
      .where('regionTranslations.languageCode', '=', language)
      .execute();
  }

  async isActive(code: string): Promise<boolean> {
    const row = await this.db.query
      .selectFrom('regions')
      .select('code')
      .where('code', '=', code)
      .where('isActive', '=', true)
      .executeTakeFirst();
    return row !== undefined;
  }
}
