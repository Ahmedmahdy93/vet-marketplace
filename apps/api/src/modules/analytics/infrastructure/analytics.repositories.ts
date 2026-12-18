import { Money } from '@vet/money';
import { type RawBuilder, sql, type UpdateObject } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { ReportingDatabase } from '../../../shared/database/reporting-database.js';
import type { DomainEvent } from '../../../shared/events/index.js';
import type {
  ArchiveRepository,
  ArchiveStatus,
  CheckRunsRepository,
  FactsRepository,
  ReconciliationRun,
  ReportsRepository,
  RetryRule,
} from '../application/ports.js';
import {
  type ArchivedEvent,
  type CategoryCopy,
  type ClaimFacts,
  type ClaimStepKind,
  firstDayOf,
  type IssuedStatement,
  type Name,
  type OrderStep,
  type PlacedOrder,
  type ProductCopy,
  quoteOf,
  type SellerCopy,
  type StatementChange,
} from '../domain/event-facts.js';
import {
  CHECK_KINDS,
  type CheckKind,
  type CheckResult,
  type Gap,
  type StatementTotals,
  type StoreTotals,
} from '../domain/reconciliation.js';
import type { ReportPeriod } from '../domain/report-period.js';
import type { DaySales, ProductSales } from '../domain/store-report.js';
import type { DB } from './database.types.js';

const CAIRO = 'Africa/Cairo';

/** A Cairo calendar day as a date parameter. */
function dateOf(day: string): RawBuilder<Date> {
  return sql<Date>`${day}::date`;
}

function moneyOf(value: string | null | undefined): Money {
  return Money.of(value ?? '0');
}

// Raw SQL below names columns in snake_case: the camel-case plugin only renames the builder's own.

/** Fills a step's time once: the time already there wins. */
function fill(column: string, at: Date): RawBuilder<Date> {
  return sql<Date>`coalesce(${sql.ref(column)}, ${at})`;
}

/** Takes the event's value only when its sequence number is higher than the row's status sequence. */
function bySequence<T>(column: string, value: T, sequenceNumber: number): RawBuilder<T> {
  return sql<T>`case when status_sequence < ${String(sequenceNumber)} then ${value} else ${sql.ref(column)} end`;
}

function nextSequence(sequenceNumber: number): RawBuilder<string> {
  return sql<string>`greatest(status_sequence, ${String(sequenceNumber)})`;
}

/** `analytics.domain_events`: stored once by event id, projected in the order events happened. */
/** The user id of an event's stored actor (`{ userId }`), null for the system. */
function actorUserIdOf(actor: unknown): string | null {
  if (typeof actor !== 'object' || actor === null || !('userId' in actor)) return null;
  return typeof actor.userId === 'string' ? actor.userId : null;
}

export class KyselyArchiveRepository implements ArchiveRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async store(event: DomainEvent): Promise<boolean> {
    const row = await this.db.query
      .insertInto('domainEvents')
      .values({
        eventId: event.id,
        eventType: event.type,
        schemaVersion: event.schemaVersion,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        sequenceNumber: String(event.sequenceNumber),
        payload: JSON.stringify(event.payload),
        actor: event.actor === null ? null : JSON.stringify(event.actor),
        requestContext: event.requestContext === null ? null : JSON.stringify(event.requestContext),
        occurredAt: event.occurredAt,
      })
      .onConflict((oc) => oc.column('eventId').doNothing())
      .returning('eventId')
      .executeTakeFirst();
    return row !== undefined;
  }

  async due(limit: number, maxAttempts: number): Promise<readonly string[]> {
    const rows = await this.db.query
      .selectFrom('domainEvents')
      .select('eventId')
      .where('projectedAt', 'is', null)
      .where('attempts', '<', maxAttempts)
      .where((eb) =>
        eb.or([eb('nextAttemptAt', 'is', null), eb('nextAttemptAt', '<=', sql<Date>`now()`)]),
      )
      .orderBy('occurredAt')
      .orderBy('eventId')
      .limit(limit)
      .execute();
    return rows.map((row) => row.eventId);
  }

  async lockWaiting(eventId: string): Promise<ArchivedEvent | undefined> {
    const row = await this.db.query
      .selectFrom('domainEvents')
      .select(['eventId', 'eventType', 'sequenceNumber', 'occurredAt', 'payload', 'actor'])
      .where('eventId', '=', eventId)
      .where('projectedAt', 'is', null)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return {
      eventId: row.eventId,
      type: row.eventType,
      sequenceNumber: Number(row.sequenceNumber),
      occurredAt: row.occurredAt,
      payload: row.payload,
      actorUserId: actorUserIdOf(row.actor),
    };
  }

  async markProjected(eventId: string): Promise<void> {
    await this.db.query
      .updateTable('domainEvents')
      .set({ projectedAt: sql<Date>`now()`, lastError: null, nextAttemptAt: null })
      .where('eventId', '=', eventId)
      .execute();
  }

  async recordFailure(eventId: string, error: string, retry: RetryRule): Promise<number> {
    const row = await this.db.query
      .updateTable('domainEvents')
      .set({
        attempts: sql<number>`attempts + 1`,
        lastError: error,
        // The wait doubles with every failed try before this one: 5 s, 10 s, ... up to the cap.
        nextAttemptAt: sql<Date>`now() + least(${retry.baseSeconds} * power(2, attempts), ${retry.capSeconds}) * interval '1 second'`,
      })
      .where('eventId', '=', eventId)
      .where('projectedAt', 'is', null)
      .returning('attempts')
      .executeTakeFirst();
    return row?.attempts ?? 0;
  }

  async resetFailed(maxAttempts: number): Promise<number> {
    const result = await this.db.query
      .updateTable('domainEvents')
      .set({ attempts: 0, nextAttemptAt: null })
      .where('projectedAt', 'is', null)
      .where('attempts', '>=', maxAttempts)
      .executeTakeFirst();
    return Number(result.numUpdatedRows);
  }

  async status(maxAttempts: number): Promise<ArchiveStatus> {
    const [counts, failures] = await Promise.all([
      this.db.query
        .selectFrom('domainEvents')
        .select([
          sql<number>`(count(*) filter (where attempts < ${maxAttempts}))::integer`.as('waiting'),
          sql<number>`(count(*) filter (where attempts >= ${maxAttempts}))::integer`.as('failed'),
          sql<Date | null>`min(occurred_at) filter (where attempts < ${maxAttempts})`.as(
            'oldestWaitingAt',
          ),
        ])
        .where('projectedAt', 'is', null)
        .executeTakeFirstOrThrow(),
      this.db.query
        .selectFrom('domainEvents')
        .select(['eventId', 'eventType', 'occurredAt', 'attempts', 'lastError'])
        .where('projectedAt', 'is', null)
        .where('attempts', '>=', maxAttempts)
        .orderBy('occurredAt', 'desc')
        .limit(20)
        .execute(),
    ]);
    return {
      waiting: counts.waiting,
      failed: counts.failed,
      oldestWaitingAt: counts.oldestWaitingAt,
      failures,
    };
  }

  async deleteProjectedBefore(cutoff: Date, limit: number): Promise<number> {
    const result = await this.db.query
      .deleteFrom('domainEvents')
      .where('eventId', 'in', (eb) =>
        eb
          .selectFrom('domainEvents')
          .select('eventId')
          .where('projectedAt', 'is not', null)
          .where('occurredAt', '<', cutoff)
          .limit(limit),
      )
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}

/** The facts and read copies the projections keep. */
export class KyselyFactsRepository implements FactsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insertOrder(order: PlacedOrder, sequenceNumber: number): Promise<boolean> {
    const inserted = await this.db.query
      .insertInto('orderFacts')
      .values({
        orderId: order.orderId,
        number: order.number,
        checkoutId: order.checkoutId,
        organizationId: order.organizationId,
        sellerId: order.sellerId,
        sellerIsPlatform: order.sellerIsPlatform,
        paymentMethod: order.paymentMethod,
        regionCode: order.shipToRegionCode,
        quoteId: quoteOf(order),
        placedAt: order.placedAt,
        linesTotal: order.linesTotal.toJSON(),
        deliveryFee: order.deliveryFee.toJSON(),
        roundingAmount: order.roundingAmount.toJSON(),
        totalDue: order.totalDue.toJSON(),
        commissionTotal: order.commissionTotal.toJSON(),
        lineCount: order.lines.length,
        status: order.status,
        statusSequence: String(sequenceNumber),
      })
      .onConflict((oc) => oc.column('orderId').doNothing())
      .returning('orderId')
      .executeTakeFirst();
    if (inserted === undefined) return false;
    await this.db.query
      .insertInto('orderLineFacts')
      .values(
        order.lines.map((line) => ({
          orderLineId: line.orderLineId,
          orderId: order.orderId,
          position: line.position,
          offerId: line.offerId,
          quoteId: line.quoteId,
          productId: line.productId,
          categoryId: line.categoryId,
          quantity: line.quantity,
          listUnitPrice: line.listUnitPrice.toJSON(),
          unitPrice: line.unitPrice.toJSON(),
          lineTotal: line.lineTotal.toJSON(),
          vatPercent: line.vatPercent?.toJSON() ?? null,
          commissionPercent: line.commissionPercent.toJSON(),
          commissionAmount: line.commissionAmount.toJSON(),
        })),
      )
      .onConflict((oc) => oc.column('orderLineId').doNothing())
      .execute();
    return true;
  }

  async applyOrderStep(step: OrderStep, sequenceNumber: number): Promise<boolean> {
    const at = step.changedAt;
    const times = ((): UpdateObject<DB, 'orderFacts'> => {
      switch (step.status) {
        case 'accepted':
          return { acceptedAt: fill('accepted_at', at) };
        case 'rejected':
          return { rejectedAt: fill('rejected_at', at) };
        case 'shipped':
          return { shippedAt: fill('shipped_at', at) };
        case 'delivered':
          return { deliveredAt: fill('delivered_at', at) };
        case 'delivery_failed':
          return { deliveryFailedAt: fill('delivery_failed_at', at) };
        case 'cancelled':
          // Both fill together, so the side that cancelled stays the first one recorded.
          return {
            cancelledAt: fill('cancelled_at', at),
            cancelledBy: sql<string>`coalesce(cancelled_by, ${step.actorKind})`,
          };
        case 'closed':
          return {
            closedAt: fill('closed_at', at),
            ...(step.deliveredAt === undefined || step.deliveredAt === null
              ? {}
              : { deliveredAt: fill('delivered_at', step.deliveredAt) }),
          };
      }
    })();
    const row = await this.db.query
      .updateTable('orderFacts')
      .set({
        ...times,
        status: bySequence('status', step.status, sequenceNumber),
        statusSequence: nextSequence(sequenceNumber),
      })
      .where('orderId', '=', step.orderId)
      .returning('orderId')
      .executeTakeFirst();
    return row !== undefined;
  }

  async insertClaim(claim: ClaimFacts, openedAt: Date, sequenceNumber: number): Promise<void> {
    await this.db.query
      .insertInto('claimFacts')
      .values({
        claimId: claim.claimId,
        number: claim.number,
        orderId: claim.orderId,
        orderLineId: claim.orderLineId,
        organizationId: claim.organizationId,
        sellerId: claim.sellerId,
        sellerIsPlatform: claim.sellerIsPlatform,
        productId: claim.productId,
        kind: claim.kind,
        quantity: claim.quantity,
        openedAt,
        status: claim.status,
        statusSequence: String(sequenceNumber),
      })
      .onConflict((oc) => oc.column('claimId').doNothing())
      .execute();
  }

  async applyClaimStep(
    step: ClaimStepKind,
    claim: ClaimFacts,
    at: Date,
    sequenceNumber: number,
  ): Promise<boolean> {
    const answer: UpdateObject<DB, 'claimFacts'> =
      step === 'resolved' || step === 'closed'
        ? {
            resolution: bySequence('resolution', claim.resolution ?? null, sequenceNumber),
            refundAmount: bySequence(
              'refund_amount',
              claim.refundAmount?.toJSON() ?? null,
              sequenceNumber,
            ),
          }
        : {};
    const times = ((): UpdateObject<DB, 'claimFacts'> => {
      switch (step) {
        case 'resolved':
          return { firstAnsweredAt: fill('first_answered_at', at) };
        case 'disputed':
          return { disputedAt: fill('disputed_at', at) };
        case 'withdrawn':
          return { withdrawnAt: fill('withdrawn_at', at) };
        case 'closed':
          return {
            closedAt: fill('closed_at', at),
            decidedBy: sql<string | null>`coalesce(decided_by, ${claim.decidedBy ?? null})`,
          };
      }
    })();
    const row = await this.db.query
      .updateTable('claimFacts')
      .set({
        ...answer,
        ...times,
        status: bySequence('status', claim.status, sequenceNumber),
        statusSequence: nextSequence(sequenceNumber),
      })
      .where('claimId', '=', claim.claimId)
      .returning('claimId')
      .executeTakeFirst();
    return row !== undefined;
  }

  async insertStatement(statement: IssuedStatement, sequenceNumber: number): Promise<boolean> {
    const lineIds = [...new Set(statement.orderLineIds ?? [])];
    if (lineIds.length > 0) {
      const known = await this.db.query
        .selectFrom('orderLineFacts')
        .select((eb) => eb.fn.countAll<string>().as('count'))
        .where('orderLineId', 'in', lineIds)
        .executeTakeFirstOrThrow();
      // An order it bills is not projected yet: link nothing until every line is there.
      if (Number(known.count) < lineIds.length) return false;
    }
    await this.db.query
      .insertInto('statementFacts')
      .values({
        statementId: statement.statementId,
        sellerId: statement.sellerId,
        periodMonth: dateOf(firstDayOf(statement.month)),
        lineCount: statement.lineCount,
        salesTotal: statement.salesTotal.toJSON(),
        commissionTotal: statement.commissionTotal.toJSON(),
        adjustmentsTotal: statement.adjustmentsTotal.toJSON(),
        vatAmount: statement.vatAmount.toJSON(),
        totalDue: statement.totalDue.toJSON(),
        dueDate: dateOf(statement.dueDate),
        issuedAt: statement.issuedAt,
        paidTotal: Money.zero().toJSON(),
        balance: statement.totalDue.toJSON(),
        status: statement.status,
        statusSequence: String(sequenceNumber),
      })
      .onConflict((oc) => oc.column('statementId').doNothing())
      .execute();
    if (statement.adjustments.length > 0) {
      await this.db.query
        .insertInto('statementAdjustmentFacts')
        .values(
          statement.adjustments.map((adjustment) => ({
            adjustmentId: adjustment.adjustmentId,
            statementId: statement.statementId,
            kind: adjustment.kind,
            amount: adjustment.amount.toJSON(),
            claimId: adjustment.claimId,
          })),
        )
        .onConflict((oc) => oc.column('adjustmentId').doNothing())
        .execute();
    }
    if (lineIds.length > 0) {
      await this.db.query
        .updateTable('orderLineFacts')
        .set({ statementId: statement.statementId })
        .where('orderLineId', 'in', lineIds)
        .where('statementId', 'is', null)
        .execute();
    }
    return true;
  }

  async applyStatementChange(change: StatementChange, sequenceNumber: number): Promise<boolean> {
    const overdueAt = change.overdueAt;
    const row = await this.db.query
      .updateTable('statementFacts')
      .set({
        paidTotal: bySequence('paid_total', change.paidTotal.toJSON(), sequenceNumber),
        balance: bySequence('balance', change.balance.toJSON(), sequenceNumber),
        status: bySequence('status', change.status, sequenceNumber),
        statusSequence: nextSequence(sequenceNumber),
        ...(overdueAt === undefined || overdueAt === null
          ? {}
          : { overdueAt: fill('overdue_at', overdueAt) }),
      })
      .where('statementId', '=', change.statementId)
      .returning('statementId')
      .executeTakeFirst();
    return row !== undefined;
  }

  async upsertSeller(seller: SellerCopy, sequenceNumber: number): Promise<void> {
    const values = {
      storeName: seller.storeName,
      isPlatform: seller.isPlatform,
      status: seller.status,
      regionCode: seller.regionCode,
      sourceSequence: String(sequenceNumber),
    };
    await this.db.query
      .insertInto('sellers')
      .values({ sellerId: seller.sellerId, ...values })
      .onConflict((oc) =>
        oc
          .column('sellerId')
          .doUpdateSet(values)
          .where('sellers.sourceSequence', '<', String(sequenceNumber)),
      )
      .execute();
  }

  async upsertProduct(product: ProductCopy, sequenceNumber: number): Promise<void> {
    const values = {
      categoryId: product.categoryId,
      brandId: product.brandId,
      status: product.status,
      deleted: product.deleted,
      mergedIntoId: product.mergedIntoId,
      sourceSequence: String(sequenceNumber),
    };
    const applied = await this.db.query
      .insertInto('products')
      .values({ productId: product.productId, ...values })
      .onConflict((oc) =>
        oc
          .column('productId')
          .doUpdateSet(values)
          .where('products.sourceSequence', '<', String(sequenceNumber)),
      )
      .returning('productId')
      .executeTakeFirst();
    if (applied === undefined) return;
    await this.replaceNames('product_names', 'product_id', product.productId, product.names);
  }

  async upsertCategory(category: CategoryCopy, sequenceNumber: number): Promise<void> {
    const values = {
      parentId: category.parentId,
      deleted: category.deleted,
      sourceSequence: String(sequenceNumber),
    };
    const applied = await this.db.query
      .insertInto('categories')
      .values({ categoryId: category.categoryId, ...values })
      .onConflict((oc) =>
        oc
          .column('categoryId')
          .doUpdateSet(values)
          .where('categories.sourceSequence', '<', String(sequenceNumber)),
      )
      .returning('categoryId')
      .executeTakeFirst();
    if (applied === undefined) return;
    await this.replaceNames('category_names', 'category_id', category.categoryId, category.names);
  }

  /** A copy's names are replaced whole, so a language the event no longer carries goes. */
  private async replaceNames(
    table: 'product_names' | 'category_names',
    key: 'product_id' | 'category_id',
    id: string,
    names: readonly Name[],
  ): Promise<void> {
    const target = sql.table(`${this.db.schema}.${table}`);
    await sql`delete from ${target} where ${sql.ref(key)} = ${id}`.execute(this.db.query);
    if (names.length === 0) return;
    const rows = names.map((name) => sql`(${id}, ${name.languageCode}, ${name.name})`);
    await sql`insert into ${target} (${sql.ref(key)}, language_code, name) values ${sql.join(rows)}`.execute(
      this.db.query,
    );
  }

  placedOn(day: string): Promise<readonly StoreTotals[]> {
    return this.storeTotals('placed_at', day);
  }

  closedOn(day: string): Promise<readonly StoreTotals[]> {
    return this.storeTotals('closed_at', day);
  }

  private async storeTotals(
    column: 'placed_at' | 'closed_at',
    day: string,
  ): Promise<readonly StoreTotals[]> {
    const rows = await this.db.query
      .selectFrom('orderFacts')
      .select([
        'sellerId',
        sql<number>`count(*)::integer`.as('orders'),
        sql<string>`sum(lines_total)`.as('linesTotal'),
        sql<string>`sum(commission_total)`.as('commissionTotal'),
      ])
      .where(sql<boolean>`(${sql.ref(column)} at time zone ${CAIRO})::date = ${dateOf(day)}`)
      .groupBy('sellerId')
      .execute();
    return rows.map((row) => ({
      sellerId: row.sellerId,
      orders: row.orders,
      linesTotal: moneyOf(row.linesTotal),
      commissionTotal: moneyOf(row.commissionTotal),
    }));
  }

  async statementsOf(month: string): Promise<readonly StatementTotals[]> {
    const rows = await this.db.query
      .selectFrom('statementFacts as s')
      .select([
        's.statementId',
        's.sellerId',
        sql<number>`(select count(*) from analytics.order_line_facts l where l.statement_id = s.statement_id)::integer`.as(
          'lineCount',
        ),
        sql<
          string | null
        >`(select sum(l.commission_amount) from analytics.order_line_facts l where l.statement_id = s.statement_id)`.as(
          'commissionTotal',
        ),
        sql<
          string | null
        >`(select sum(a.amount) from analytics.statement_adjustment_facts a where a.statement_id = s.statement_id)`.as(
          'adjustmentsTotal',
        ),
      ])
      .where('s.periodMonth', '=', dateOf(firstDayOf(month)))
      .execute();
    return rows.map((row) => ({
      statementId: row.statementId,
      sellerId: row.sellerId,
      lineCount: row.lineCount,
      commissionTotal: moneyOf(row.commissionTotal),
      adjustmentsTotal: moneyOf(row.adjustmentsTotal),
    }));
  }
}

/**
 * The store reports over the views, on the reporting connection: the read replica in production.
 * Each read is one statement; a read the replica cancels runs once more, then the request is 503.
 */
export class KyselyReportsRepository implements ReportsRepository {
  constructor(private readonly db: ReportingDatabase<DB>) {}

  async salesByDay(sellerId: string, period: ReportPeriod): Promise<readonly DaySales[]> {
    const rows = await this.db.read((query) =>
      query
        .selectFrom('sellerDaily')
        .select([
          sql<string>`to_char(day, 'YYYY-MM-DD')`.as('day'),
          'orders',
          'gmv',
          'closedOrders',
          'netSales',
          'closedCommission',
        ])
        .where('sellerId', '=', sellerId)
        .where('day', '>=', dateOf(period.from))
        .where('day', '<=', dateOf(period.to))
        .orderBy('day')
        .execute(),
    );
    return rows.map((row) => ({
      day: row.day,
      orders: row.orders ?? 0,
      gmv: moneyOf(row.gmv),
      closedOrders: row.closedOrders ?? 0,
      netSales: moneyOf(row.netSales),
      commission: moneyOf(row.closedCommission),
    }));
  }

  async topProducts(
    sellerId: string,
    period: ReportPeriod,
    limit: number,
  ): Promise<readonly ProductSales[]> {
    // A merged duplicate's sales count under the product that stays, at the end of the chain;
    // counted by line, an order with both of them counts once.
    const productId = sql<string>`coalesce(label.survivor_id, line.product_id)`;
    const rows = await this.db.read((query) =>
      query
        .selectFrom('salesLines as line')
        .leftJoin('productLabels as label', 'label.productId', 'line.productId')
        .select([
          productId.as('productId'),
          sql<number>`count(DISTINCT line.order_id)::integer`.as('orders'),
          sql<number>`sum(line.quantity)::integer`.as('quantity'),
          sql<string>`sum(line.line_total)`.as('gmv'),
        ])
        .where('line.sellerId', '=', sellerId)
        .where('line.day', '>=', dateOf(period.from))
        .where('line.day', '<=', dateOf(period.to))
        .groupBy(productId)
        .orderBy(sql`sum(line.line_total)`, 'desc')
        .orderBy(productId)
        .limit(limit)
        .execute(),
    );
    return rows.map((row) => ({
      productId: row.productId,
      orders: row.orders,
      quantity: row.quantity,
      gmv: moneyOf(row.gmv),
    }));
  }

  async productViews(
    productIds: readonly string[],
    period: ReportPeriod,
  ): Promise<ReadonlyMap<string, number>> {
    const views = new Map<string, number>();
    if (productIds.length === 0) return views;
    // A merged duplicate's views count under the product that stays, as its sales do.
    const productId = sql<string>`coalesce(label.survivor_id, v.product_id)`;
    const rows = await this.db.read((query) =>
      query
        .selectFrom('productViewsDaily as v')
        .leftJoin('productLabels as label', 'label.productId', 'v.productId')
        .select([productId.as('productId'), sql<string>`sum(v.views)`.as('views')])
        .where('v.day', '>=', dateOf(period.from))
        .where('v.day', '<=', dateOf(period.to))
        .where(productId, 'in', [...productIds])
        .groupBy(productId)
        .execute(),
    );
    for (const row of rows) views.set(row.productId, Number(row.views));
    return views;
  }

  async productNames(productIds: readonly string[]): Promise<ReadonlyMap<string, readonly Name[]>> {
    const names = new Map<string, Name[]>();
    if (productIds.length === 0) return names;
    const rows = await this.db.read((query) =>
      query
        .selectFrom('productNames')
        .select(['productId', 'languageCode', 'name'])
        .where('productId', 'in', [...productIds])
        .execute(),
    );
    for (const row of rows) {
      const list = names.get(row.productId) ?? [];
      list.push({ languageCode: row.languageCode, name: row.name });
      names.set(row.productId, list);
    }
    return names;
  }
}

/** The nightly check's record, on the primary inside the check's unit of work. */
export class KyselyCheckRunsRepository implements CheckRunsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async recordRun(result: CheckResult): Promise<ReconciliationRun> {
    const row = await this.db.query
      .insertInto('reconciliationRuns')
      .values({
        checkKind: result.checkKind,
        period: result.period,
        checked: result.checked,
        gaps: JSON.stringify(result.gaps),
      })
      .returning(['runId', 'ranAt'])
      .executeTakeFirstOrThrow();
    return { ...result, runId: row.runId, ranAt: row.ranAt };
  }

  async latestRuns(): Promise<readonly ReconciliationRun[]> {
    const rows = await this.db.query
      .selectFrom('reconciliationRuns')
      .selectAll()
      .distinctOn('checkKind')
      .orderBy('checkKind')
      .orderBy('ranAt', 'desc')
      .execute();
    return rows.map((row) => ({
      runId: row.runId,
      checkKind: checkKind(row.checkKind),
      period: row.period,
      checked: row.checked,
      gaps: row.gaps as unknown as readonly Gap[],
      ranAt: row.ranAt,
    }));
  }
}

function checkKind(value: string): CheckKind {
  const kind = CHECK_KINDS.find((candidate) => candidate === value);
  if (kind === undefined) throw new Error(`Unknown check kind ${value}`);
  return kind;
}
