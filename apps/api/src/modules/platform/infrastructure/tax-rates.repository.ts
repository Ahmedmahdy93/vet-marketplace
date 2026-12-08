import { Percent } from '@vet/money';
import { sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { NewTaxRate, TaxRatesRepository } from '../application/ports.js';
import { isTaxCategory, type TaxRate } from '../domain/tax-rate.js';
import type { DB } from './database.types.js';

interface Row {
  id: string;
  taxCategory: string;
  vatPercent: string;
  startsAt: string;
  endsAt: string | null;
  createdAt: Date;
  createdBy: string | null;
}

/** Dates travel as `yyyy-mm-dd` text: a JS Date would shift them by the server's time zone. */
const columns = [
  'id',
  'taxCategory',
  'vatPercent',
  sql<string>`starts_at::text`.as('startsAt'),
  sql<string | null>`ends_at::text`.as('endsAt'),
  'createdAt',
  'createdBy',
] as const;

function toRate(row: Row): TaxRate {
  if (!isTaxCategory(row.taxCategory)) {
    throw new Error(`platform.tax_rates holds an unknown tax category ${row.taxCategory}`);
  }
  return {
    id: row.id,
    taxCategory: row.taxCategory,
    vatPercent: Percent.of(row.vatPercent),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  };
}

export class KyselyTaxRatesRepository implements TaxRatesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async list(): Promise<readonly TaxRate[]> {
    const rows = await this.db.query
      .selectFrom('taxRates')
      .select(columns)
      .orderBy('taxCategory')
      .orderBy('startsAt')
      .execute();
    return rows.map(toRate);
  }

  async insert(rate: NewTaxRate): Promise<TaxRate> {
    const row = await this.db.query
      .insertInto('taxRates')
      .values({
        taxCategory: rate.taxCategory,
        vatPercent: rate.vatPercent.toJSON(),
        startsAt: rate.startsAt,
        createdBy: rate.createdBy,
      })
      .returning(columns)
      .executeTakeFirstOrThrow();
    return toRate(row);
  }

  async endPeriod(id: string, endsAt: string): Promise<void> {
    await this.db.query
      .updateTable('taxRates')
      .set({ endsAt })
      .where('id', '=', id)
      .where('endsAt', 'is', null)
      .execute();
  }
}
