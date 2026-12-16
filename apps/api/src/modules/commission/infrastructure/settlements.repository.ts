import { Money, Percent } from '@vet/money';
import { sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  AdjustmentFilter,
  AdjustmentsRepository,
  NewAdjustment,
  NewPayment,
  PaymentsRepository,
  StandingsRepository,
} from '../application/ports.js';
import {
  type Adjustment,
  isAdjustmentKind,
  isPaymentKind,
  isPaymentMethod,
  type PaymentMethod,
  type SettlementPayment,
  type Standing,
} from '../domain/settlement.js';
import type { DB } from './database.types.js';
import { monthEnd } from './statements.repository.js';

const adjustmentColumns = [
  'id',
  'sellerId',
  'kind',
  'amount',
  'reason',
  'claimId',
  'claimNumber',
  'orderNumber',
  'refundAmount',
  'commissionPercent',
  'carriedFromStatementId',
  'recordedBy',
  'recordedAt',
  'statementId',
] as const;

interface AdjustmentRow {
  id: string;
  sellerId: string;
  kind: string;
  amount: string;
  reason: string | null;
  claimId: string | null;
  claimNumber: string | null;
  orderNumber: string | null;
  refundAmount: string | null;
  commissionPercent: string | null;
  carriedFromStatementId: string | null;
  recordedBy: string | null;
  recordedAt: Date;
  statementId: string | null;
}

function toAdjustment(row: AdjustmentRow): Adjustment {
  if (!isAdjustmentKind(row.kind)) throw new Error(`Unknown adjustment kind ${row.kind}`);
  return {
    id: row.id,
    sellerId: row.sellerId,
    kind: row.kind,
    amount: Money.of(row.amount),
    reason: row.reason,
    claim:
      row.claimId === null ||
      row.claimNumber === null ||
      row.orderNumber === null ||
      row.refundAmount === null ||
      row.commissionPercent === null
        ? null
        : {
            claimId: row.claimId,
            claimNumber: row.claimNumber,
            orderNumber: row.orderNumber,
            refundAmount: Money.of(row.refundAmount),
            commissionPercent: Percent.of(row.commissionPercent),
          },
    carriedFromStatementId: row.carriedFromStatementId,
    recordedBy: row.recordedBy,
    recordedAt: row.recordedAt,
    statementId: row.statementId,
  };
}

export class KyselyAdjustmentsRepository implements AdjustmentsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(adjustment: NewAdjustment): Promise<Adjustment | undefined> {
    const row = await this.db.query
      .insertInto('statementAdjustments')
      .values({
        sellerId: adjustment.sellerId,
        kind: adjustment.kind,
        amount: adjustment.amount.toJSON(),
        reason: adjustment.reason,
        claimId: adjustment.claim?.claimId ?? null,
        claimNumber: adjustment.claim?.claimNumber ?? null,
        orderNumber: adjustment.claim?.orderNumber ?? null,
        refundAmount: adjustment.claim?.refundAmount.toJSON() ?? null,
        commissionPercent: adjustment.claim?.commissionPercent.toJSON() ?? null,
        carriedFromStatementId: adjustment.carriedFromStatementId,
        recordedBy: adjustment.recordedBy,
        statementId: adjustment.statementId,
      })
      .onConflict((conflict) => conflict.column('claimId').doNothing())
      .returning(adjustmentColumns)
      .executeTakeFirst();
    return row === undefined ? undefined : toAdjustment(row);
  }

  async waiting(sellerId: string, month: string): Promise<readonly Adjustment[]> {
    const rows = await this.db.query
      .selectFrom('statementAdjustments')
      .select(adjustmentColumns)
      .where('sellerId', '=', sellerId)
      .where('statementId', 'is', null)
      .where('recordedAt', '<', monthEnd(month))
      .orderBy('recordedAt')
      .orderBy('id')
      .forUpdate()
      .execute();
    return rows.map(toAdjustment);
  }

  async attach(statementId: string, adjustmentIds: readonly string[]): Promise<number> {
    if (adjustmentIds.length === 0) return 0;
    const result = await this.db.query
      .updateTable('statementAdjustments')
      .set({ statementId })
      .where(sql<boolean>`id = any(${[...adjustmentIds]}::uuid[])`)
      .where('statementId', 'is', null)
      .executeTakeFirst();
    return Number(result.numUpdatedRows);
  }

  async listOf(statementId: string): Promise<readonly Adjustment[]> {
    const rows = await this.db.query
      .selectFrom('statementAdjustments')
      .select(adjustmentColumns)
      .where('statementId', '=', statementId)
      .orderBy('recordedAt')
      .orderBy('id')
      .execute();
    return rows.map(toAdjustment);
  }

  async list(filter: AdjustmentFilter): Promise<readonly Adjustment[]> {
    let query = this.db.query
      .selectFrom('statementAdjustments')
      .select(adjustmentColumns)
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.sellerId !== undefined) query = query.where('sellerId', '=', filter.sellerId);
    if (filter.kind !== undefined) query = query.where('kind', '=', filter.kind);
    if (filter.waiting !== undefined) {
      query = query.where('statementId', filter.waiting ? 'is' : 'is not', null);
    }
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toAdjustment);
  }
}

const paymentColumns = [
  'id',
  'statementId',
  'sellerId',
  'kind',
  'amount',
  'method',
  'reference',
  sql<string | null>`received_on::text`.as('receivedOn'),
  'reversesPaymentId',
  'reason',
  'recordedBy',
  'createdAt',
] as const;

interface PaymentRow {
  id: string;
  statementId: string;
  sellerId: string;
  kind: string;
  amount: string;
  method: string | null;
  reference: string | null;
  receivedOn: string | null;
  reversesPaymentId: string | null;
  reason: string | null;
  recordedBy: string;
  createdAt: Date;
}

function paymentMethod(value: string | null): PaymentMethod | null {
  if (value === null) return null;
  if (!isPaymentMethod(value)) throw new Error(`Unknown settlement payment method ${value}`);
  return value;
}

function toPayment(row: PaymentRow): SettlementPayment {
  if (!isPaymentKind(row.kind)) throw new Error(`Unknown settlement payment kind ${row.kind}`);
  return {
    id: row.id,
    statementId: row.statementId,
    sellerId: row.sellerId,
    kind: row.kind,
    amount: Money.of(row.amount),
    method: paymentMethod(row.method),
    reference: row.reference,
    receivedOn: row.receivedOn,
    reversesPaymentId: row.reversesPaymentId,
    reason: row.reason,
    recordedBy: row.recordedBy,
    createdAt: row.createdAt,
  };
}

export class KyselyPaymentsRepository implements PaymentsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(payment: NewPayment): Promise<SettlementPayment | undefined> {
    const row = await this.db.query
      .insertInto('settlementPayments')
      .values({
        statementId: payment.statementId,
        sellerId: payment.sellerId,
        kind: payment.kind,
        amount: payment.amount.toJSON(),
        method: payment.method,
        reference: payment.reference,
        receivedOn: payment.receivedOn === null ? null : sql<Date>`${payment.receivedOn}::date`,
        reversesPaymentId: payment.reversesPaymentId,
        reason: payment.reason,
        recordedBy: payment.recordedBy,
      })
      .onConflict((conflict) => conflict.column('reversesPaymentId').doNothing())
      .returning(paymentColumns)
      .executeTakeFirst();
    return row === undefined ? undefined : toPayment(row);
  }

  async find(paymentId: string): Promise<SettlementPayment | undefined> {
    const row = await this.db.query
      .selectFrom('settlementPayments')
      .select(paymentColumns)
      .where('id', '=', paymentId)
      .executeTakeFirst();
    return row === undefined ? undefined : toPayment(row);
  }

  async listOf(statementId: string): Promise<readonly SettlementPayment[]> {
    const rows = await this.db.query
      .selectFrom('settlementPayments')
      .select(paymentColumns)
      .where('statementId', '=', statementId)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    return rows.map(toPayment);
  }
}

const standingColumns = ['sellerId', 'overdueCount', 'version'] as const;

export class KyselyStandingsRepository implements StandingsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async recount(sellerId: string): Promise<Standing> {
    await this.db.query
      .insertInto('sellerStandings')
      .values({ sellerId, overdueCount: 0 })
      .onConflict((conflict) => conflict.column('sellerId').doNothing())
      .execute();
    // The lock comes first: the count after it sees every change committed before it.
    const current = await this.db.query
      .selectFrom('sellerStandings')
      .select(standingColumns)
      .where('sellerId', '=', sellerId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const counted = await this.db.query
      .selectFrom('settlementStatements')
      .select(sql<number>`count(*)::integer`.as('overdue'))
      .where('sellerId', '=', sellerId)
      .where('status', '=', 'open')
      .where('overdueAt', 'is not', null)
      .executeTakeFirstOrThrow();
    if (counted.overdue === current.overdueCount) return current;
    return this.db.query
      .updateTable('sellerStandings')
      .set({
        overdueCount: counted.overdue,
        version: sql<number>`version + 1`,
        updatedAt: sql<Date>`now()`,
      })
      .where('sellerId', '=', sellerId)
      .returning(standingColumns)
      .executeTakeFirstOrThrow();
  }
}
