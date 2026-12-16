import { Money, Percent } from '@vet/money';
import { type RawBuilder, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewStatementLine,
  StatementFilter,
  StatementsRepository,
} from '../application/ports.js';
import { COMMISSION_SOURCE_KINDS, type CommissionSourceKind } from '../domain/period.js';
import {
  isStatementStatus,
  type Statement,
  type StatementDraft,
  type StatementLine,
  type StatementStatus,
} from '../domain/statement.js';
import type { DB } from './database.types.js';

const CAIRO = 'Africa/Cairo';

/** The first day of the month as a date; typed as the column reads, which compares and inserts it. */
function firstDay(month: string): RawBuilder<Date> {
  return sql<Date>`${`${month}-01`}::date`;
}

/** The moment the Cairo month ends: midnight in Cairo on the first day of the next one. */
function monthEnd(month: string): RawBuilder<Date> {
  return sql<Date>`((${`${month}-01`}::date + interval '1 month')::timestamp at time zone ${CAIRO})`;
}

const statementColumns = [
  'id',
  'sellerId',
  'sellerName',
  sql<string>`to_char(period_month, 'YYYY-MM')`.as('month'),
  'lineCount',
  'salesTotal',
  'commissionTotal',
  'adjustmentsTotal',
  'vatPercent',
  'vatAmount',
  'totalDue',
  sql<string>`due_date::text`.as('dueDate'),
  'status',
  'issuedAt',
  'version',
] as const;

interface StatementRow {
  id: string;
  sellerId: string;
  sellerName: string;
  month: string;
  lineCount: number;
  salesTotal: string;
  commissionTotal: string;
  adjustmentsTotal: string;
  vatPercent: string | null;
  vatAmount: string;
  totalDue: string;
  dueDate: string;
  status: string;
  issuedAt: Date;
  version: number;
}

function statementStatus(value: string): StatementStatus {
  if (!isStatementStatus(value)) throw new Error(`Unknown statement status ${value}`);
  return value;
}

function toStatement(row: StatementRow): Statement {
  return {
    id: row.id,
    sellerId: row.sellerId,
    sellerName: row.sellerName,
    month: row.month,
    lineCount: row.lineCount,
    salesTotal: Money.of(row.salesTotal),
    commissionTotal: Money.of(row.commissionTotal),
    adjustmentsTotal: Money.of(row.adjustmentsTotal),
    vatPercent: row.vatPercent === null ? null : Percent.of(row.vatPercent),
    vatAmount: Money.of(row.vatAmount),
    totalDue: Money.of(row.totalDue),
    dueDate: row.dueDate,
    status: statementStatus(row.status),
    issuedAt: row.issuedAt,
    version: row.version,
  };
}

interface LineRow {
  orderLineId: string;
  orderId: string;
  orderNumber: string;
  sellerId: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  commissionPercent: string;
  commissionAmount: string;
  commissionSourceKind: string;
  commissionSourceId: string | null;
  deliveredAt: Date;
  closedAt: Date;
  statementId: string | null;
}

const lineColumns = [
  'orderLineId',
  'orderId',
  'orderNumber',
  'sellerId',
  'productId',
  'quantity',
  'unitPrice',
  'lineTotal',
  'commissionPercent',
  'commissionAmount',
  'commissionSourceKind',
  'commissionSourceId',
  'deliveredAt',
  'closedAt',
  'statementId',
] as const;

function sourceKind(value: string): CommissionSourceKind {
  const kind = COMMISSION_SOURCE_KINDS.find((known) => known === value);
  if (kind === undefined) throw new Error(`Unknown commission source ${value}`);
  return kind;
}

function toLine(row: LineRow): StatementLine {
  return {
    orderLineId: row.orderLineId,
    orderId: row.orderId,
    orderNumber: row.orderNumber,
    sellerId: row.sellerId,
    productId: row.productId,
    quantity: row.quantity,
    unitPrice: Money.of(row.unitPrice),
    lineTotal: Money.of(row.lineTotal),
    commissionPercent: Percent.of(row.commissionPercent),
    commissionAmount: Money.of(row.commissionAmount),
    commissionSource: { kind: sourceKind(row.commissionSourceKind), id: row.commissionSourceId },
    deliveredAt: row.deliveredAt,
    closedAt: row.closedAt,
    statementId: row.statementId,
  };
}

export class KyselyStatementsRepository implements StatementsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async recordLines(lines: readonly NewStatementLine[]): Promise<number> {
    if (lines.length === 0) return 0;
    const result = await this.db.query
      .insertInto('statementLines')
      .values(
        lines.map((line) => ({
          orderLineId: line.orderLineId,
          orderId: line.orderId,
          orderNumber: line.orderNumber,
          sellerId: line.sellerId,
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice.toJSON(),
          lineTotal: line.lineTotal.toJSON(),
          commissionPercent: line.commissionPercent.toJSON(),
          commissionAmount: line.commissionAmount.toJSON(),
          commissionSourceKind: line.commissionSource.kind,
          commissionSourceId: line.commissionSource.id,
          deliveredAt: line.deliveredAt,
          closedAt: line.closedAt,
        })),
      )
      .onConflict((conflict) => conflict.column('orderLineId').doNothing())
      .executeTakeFirst();
    return Number(result.numInsertedOrUpdatedRows ?? 0n);
  }

  async sellersToBill(month: string): Promise<readonly string[]> {
    const rows = await this.db.query
      .selectFrom('statementLines')
      .select('sellerId')
      .distinct()
      .where('statementId', 'is', null)
      .where('closedAt', '<', monthEnd(month))
      .orderBy('sellerId')
      .execute();
    return rows.map((row) => row.sellerId);
  }

  async unbilledLines(sellerId: string, month: string): Promise<readonly StatementLine[]> {
    const rows = await this.db.query
      .selectFrom('statementLines')
      .select(lineColumns)
      .where('sellerId', '=', sellerId)
      .where('statementId', 'is', null)
      .where('closedAt', '<', monthEnd(month))
      .orderBy('closedAt')
      .orderBy('orderId')
      .orderBy('orderLineId')
      .forUpdate()
      .execute();
    return rows.map(toLine);
  }

  async findForMonth(sellerId: string, month: string): Promise<Statement | undefined> {
    const row = await this.db.query
      .selectFrom('settlementStatements')
      .select(statementColumns)
      .where('sellerId', '=', sellerId)
      .where('periodMonth', '=', firstDay(month))
      .executeTakeFirst();
    return row === undefined ? undefined : toStatement(row);
  }

  async insert(draft: StatementDraft): Promise<Statement | undefined> {
    const row = await this.db.query
      .insertInto('settlementStatements')
      .values({
        sellerId: draft.sellerId,
        sellerName: draft.sellerName,
        periodMonth: firstDay(draft.month),
        lineCount: draft.lineCount,
        salesTotal: draft.salesTotal.toJSON(),
        commissionTotal: draft.commissionTotal.toJSON(),
        adjustmentsTotal: draft.adjustmentsTotal.toJSON(),
        vatPercent: draft.vatPercent?.toJSON() ?? null,
        vatAmount: draft.vatAmount.toJSON(),
        totalDue: draft.totalDue.toJSON(),
        dueDate: sql<Date>`${draft.dueDate}::date`,
        status: draft.status,
        issuedAt: draft.issuedAt,
      })
      .onConflict((conflict) => conflict.columns(['sellerId', 'periodMonth']).doNothing())
      .returning(statementColumns)
      .executeTakeFirst();
    return row === undefined ? undefined : toStatement(row);
  }

  async attachLines(statementId: string, orderLineIds: readonly string[]): Promise<number> {
    if (orderLineIds.length === 0) return 0;
    // One array parameter, so a seller's month of lines never runs into the bind-parameter limit.
    const result = await this.db.query
      .updateTable('statementLines')
      .set({ statementId })
      .where(sql<boolean>`order_line_id = any(${[...orderLineIds]}::uuid[])`)
      .where('statementId', 'is', null)
      .executeTakeFirst();
    return Number(result.numUpdatedRows);
  }

  async find(statementId: string): Promise<Statement | undefined> {
    const row = await this.db.query
      .selectFrom('settlementStatements')
      .select(statementColumns)
      .where('id', '=', statementId)
      .executeTakeFirst();
    return row === undefined ? undefined : toStatement(row);
  }

  async linesOf(statementId: string): Promise<readonly StatementLine[]> {
    const rows = await this.db.query
      .selectFrom('statementLines')
      .select(lineColumns)
      .where('statementId', '=', statementId)
      .orderBy('closedAt')
      .orderBy('orderId')
      .orderBy('orderLineId')
      .execute();
    return rows.map(toLine);
  }

  async list(filter: StatementFilter): Promise<readonly Statement[]> {
    let query = this.db.query
      .selectFrom('settlementStatements')
      .select(statementColumns)
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.sellerId !== undefined) query = query.where('sellerId', '=', filter.sellerId);
    if (filter.month !== undefined) query = query.where('periodMonth', '=', firstDay(filter.month));
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toStatement);
  }
}
