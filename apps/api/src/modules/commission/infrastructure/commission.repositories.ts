import { DomainError } from '@vet/contracts';
import { Percent } from '@vet/money';
import { sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import { DatabaseQueryError } from '../../../shared/database/query-error.js';
import type {
  AgreementsRepository,
  NewAgreement,
  NewPromoPeriod,
  PromoPeriodsRepository,
  TransactionClock,
} from '../application/ports.js';
import type { Agreement, PromoPeriod } from '../domain/period.js';
import type { DB } from './database.types.js';

interface PeriodRow {
  id: string;
  sellerId: string;
  commissionPercent: string;
  startsAt: Date;
  endsAt: Date | null;
  reason: string | null;
  createdAt: Date;
  createdBy: string | null;
  updatedBy: string | null;
  version: string;
}

interface AgreementRow extends PeriodRow {
  categoryId: string | null;
}

const periodColumns = [
  'id',
  'sellerId',
  'commissionPercent',
  'startsAt',
  'endsAt',
  'reason',
  'createdAt',
  'createdBy',
  'updatedBy',
  'version',
] as const;

const agreementColumns = [...periodColumns, 'categoryId'] as const;

function toAgreement(row: AgreementRow): Agreement {
  return {
    id: row.id,
    sellerId: row.sellerId,
    categoryId: row.categoryId,
    commissionPercent: Percent.of(row.commissionPercent),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    reason: row.reason,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    version: Number(row.version),
  };
}

function toPromoPeriod(row: PeriodRow): PromoPeriod {
  if (row.endsAt === null) throw new Error(`commission.promo_periods ${row.id} has no end`);
  return {
    id: row.id,
    sellerId: row.sellerId,
    commissionPercent: Percent.of(row.commissionPercent),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    reason: row.reason,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    version: Number(row.version),
  };
}

/** An exclusion constraint refused the period: another one of the same key covers part of it. */
function overlaps(error: unknown): boolean {
  return error instanceof DatabaseQueryError && error.sqlState === '23P01';
}

/** The history guard trigger refused the change: the period was over, or the end lay in the past. */
function closed(error: unknown, table: string): boolean {
  return (
    error instanceof DatabaseQueryError &&
    error.sqlState === '23514' &&
    error.constraint === `${table}_history_check`
  );
}

export class KyselyAgreementsRepository implements AgreementsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async listBySeller(sellerId: string): Promise<readonly Agreement[]> {
    const rows = await this.db.query
      .selectFrom('agreements')
      .select(agreementColumns)
      .where('sellerId', '=', sellerId)
      .orderBy('startsAt', 'desc')
      .orderBy('createdAt', 'desc')
      .execute();
    return rows.map(toAgreement);
  }

  async listCurrent(sellerIds: readonly string[], at: Date): Promise<readonly Agreement[]> {
    if (sellerIds.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('agreements')
      .select(agreementColumns)
      .where('sellerId', 'in', [...sellerIds])
      .where((eb) => eb.or([eb('endsAt', 'is', null), eb('endsAt', '>', at)]))
      .orderBy('startsAt', 'desc')
      .execute();
    return rows.map(toAgreement);
  }

  async find(id: string): Promise<Agreement | undefined> {
    const row = await this.db.query
      .selectFrom('agreements')
      .select(agreementColumns)
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toAgreement(row);
  }

  async hasAny(sellerId: string): Promise<boolean> {
    const row = await this.db.query
      .selectFrom('agreements')
      .select('id')
      .where('sellerId', '=', sellerId)
      .limit(1)
      .executeTakeFirst();
    return row !== undefined;
  }

  async insert(agreement: NewAgreement): Promise<Agreement> {
    try {
      const row = await this.db.query
        .insertInto('agreements')
        .values({
          sellerId: agreement.sellerId,
          categoryId: agreement.categoryId,
          commissionPercent: agreement.commissionPercent.toJSON(),
          startsAt: agreement.startsAt,
          reason: agreement.reason,
          createdBy: agreement.createdBy,
        })
        .returning(agreementColumns)
        .executeTakeFirstOrThrow();
      return toAgreement(row);
    } catch (error) {
      if (overlaps(error)) throw new DomainError('commission.period_overlaps');
      throw error;
    }
  }

  async end(id: string, endsAt: Date, updatedBy: string | null): Promise<Agreement> {
    try {
      const row = await this.db.query
        .updateTable('agreements')
        .set({ endsAt, updatedBy, version: sql`version + 1` })
        .where('id', '=', id)
        .returning(agreementColumns)
        .executeTakeFirstOrThrow();
      return toAgreement(row);
    } catch (error) {
      if (closed(error, 'agreements')) throw new DomainError('commission.period_closed');
      throw error;
    }
  }
}

export class KyselyPromoPeriodsRepository implements PromoPeriodsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async listBySeller(sellerId: string): Promise<readonly PromoPeriod[]> {
    const rows = await this.db.query
      .selectFrom('promoPeriods')
      .select(periodColumns)
      .where('sellerId', '=', sellerId)
      .orderBy('startsAt', 'desc')
      .orderBy('createdAt', 'desc')
      .execute();
    return rows.map(toPromoPeriod);
  }

  async listCurrent(sellerIds: readonly string[], at: Date): Promise<readonly PromoPeriod[]> {
    if (sellerIds.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('promoPeriods')
      .select(periodColumns)
      .where('sellerId', 'in', [...sellerIds])
      .where('endsAt', '>', at)
      .orderBy('startsAt', 'desc')
      .execute();
    return rows.map(toPromoPeriod);
  }

  async find(id: string): Promise<PromoPeriod | undefined> {
    const row = await this.db.query
      .selectFrom('promoPeriods')
      .select(periodColumns)
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toPromoPeriod(row);
  }

  async insert(period: NewPromoPeriod): Promise<PromoPeriod> {
    try {
      const row = await this.db.query
        .insertInto('promoPeriods')
        .values({
          sellerId: period.sellerId,
          commissionPercent: period.commissionPercent.toJSON(),
          startsAt: period.startsAt,
          endsAt: period.endsAt,
          reason: period.reason,
          createdBy: period.createdBy,
        })
        .returning(periodColumns)
        .executeTakeFirstOrThrow();
      return toPromoPeriod(row);
    } catch (error) {
      if (overlaps(error)) throw new DomainError('commission.period_overlaps');
      throw error;
    }
  }

  async end(id: string, endsAt: Date, updatedBy: string | null): Promise<PromoPeriod> {
    try {
      const row = await this.db.query
        .updateTable('promoPeriods')
        .set({ endsAt, updatedBy, version: sql`version + 1` })
        .where('id', '=', id)
        .returning(periodColumns)
        .executeTakeFirstOrThrow();
      return toPromoPeriod(row);
    } catch (error) {
      if (closed(error, 'promo_periods')) throw new DomainError('commission.period_closed');
      throw error;
    }
  }
}

/**
 * The transaction's `now()`, constant for the whole transaction and what the guard trigger compares
 * against, to the millisecond: a JS Date holds no more, and the trigger truncates the same way.
 */
export class KyselyTransactionClock implements TransactionClock {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async now(): Promise<Date> {
    const result = await sql<{
      now: Date;
    }>`select date_trunc('milliseconds', now()) as now`.execute(this.db.query);
    const row = result.rows[0];
    if (row === undefined) throw new Error('select now() answered no row');
    return row.now;
  }
}
