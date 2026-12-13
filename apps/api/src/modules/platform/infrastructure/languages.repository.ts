import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { LanguagesRepository } from '../application/ports.js';
import type { PlatformLanguage } from '../domain/language.js';
import type { DB } from './database.types.js';

export class KyselyLanguagesRepository implements LanguagesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async all(): Promise<readonly PlatformLanguage[]> {
    const rows = await this.db.query
      .selectFrom('languages')
      .selectAll()
      .orderBy('sortOrder')
      .execute();
    return rows.map((row) => ({
      code: row.code,
      nativeName: row.nativeName,
      direction: row.direction === 'rtl' ? 'rtl' : 'ltr',
      isDefault: row.isDefault,
      requiredForPublish: row.requiredForPublish,
      status: row.status === 'active' ? 'active' : 'inactive',
      sortOrder: row.sortOrder,
    }));
  }
}
