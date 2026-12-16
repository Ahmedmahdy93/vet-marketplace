import { Money, Percent } from '@vet/money';
import { type ExpressionBuilder, type RawBuilder, type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewOrder,
  NewOrderLine,
  NewOverdueFlag,
  NewShipment,
  NewStatusChange,
  OrdersRepository,
  OverdueCandidate,
  StaffOrderFilter,
  StoreOrderTotals,
} from '../application/ports.js';
import {
  isOverdueKind,
  OVERDUE_STATUS,
  type OverdueFlag,
  type OverdueKind,
  type Shipment,
  type TargetStatus,
} from '../domain/lifecycle.js';
import {
  isCommissionSourceKind,
  isOrderStatus,
  isPaymentMethod,
  isStatusActorKind,
  type LineName,
  type Order,
  type OrderLine,
  type OrderStatus,
  type OrderTotals,
  type StatusChange,
} from '../domain/order.js';
import type {
  DB,
  OrderLines,
  Orders,
  OrderTotals as OrderTotalsRow,
  OverdueFlags,
  Shipments,
  StatusChanges,
} from './database.types.js';

/** Calendar days of the orders desk's filters are Cairo's. */
const CAIRO = 'Africa/Cairo';

export class KyselyOrdersRepository implements OrdersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async checkoutNumber(checkoutId: string): Promise<bigint> {
    // Read first: an INSERT ... ON CONFLICT draws the sequence before it sees the conflict, and
    // one checkout places its orders one after another in one transaction.
    const existing = await this.findCheckoutNumber(checkoutId);
    if (existing !== undefined) return existing;
    const inserted = await this.db.query
      .insertInto('checkoutNumbers')
      .values({ checkoutId })
      .onConflict((oc) => oc.column('checkoutId').doNothing())
      .returning('number')
      .executeTakeFirst();
    if (inserted !== undefined) return BigInt(inserted.number);
    const raced = await this.findCheckoutNumber(checkoutId);
    if (raced === undefined) throw new Error(`Checkout ${checkoutId} has no number`);
    return raced;
  }

  private async findCheckoutNumber(checkoutId: string): Promise<bigint | undefined> {
    const row = await this.db.query
      .selectFrom('checkoutNumbers')
      .select('number')
      .where('checkoutId', '=', checkoutId)
      .executeTakeFirst();
    return row === undefined ? undefined : BigInt(row.number);
  }

  async countForCheckout(checkoutId: string): Promise<number> {
    const row = await this.db.query
      .selectFrom('orders')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('checkoutId', '=', checkoutId)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async insert(order: NewOrder): Promise<Order> {
    const row = await this.db.query
      .insertInto('orders')
      .values({
        id: order.id,
        number: order.number,
        checkoutId: order.checkoutId,
        checkoutPosition: order.checkoutPosition,
        organizationId: order.organizationId,
        organizationName: order.organizationName,
        sellerId: order.sellerId,
        sellerName: order.sellerName,
        sellerIsPlatform: order.sellerIsPlatform,
        paymentMethod: order.paymentMethod,
        deliveryFee: order.deliveryFee.toJSON(),
        roundingAmount: order.roundingAmount.toJSON(),
        shipToRegionCode: order.shipTo.regionCode,
        shipToCity: order.shipTo.city,
        shipToAddressLine: order.shipTo.addressLine,
        shipToContactName: order.shipTo.contactName,
        shipToPhone: order.shipTo.phone,
        sellerTaxNumber: order.sellerTaxNumber,
        sellerLegalName: order.sellerLegalName,
        sellerCommercialRegisterNumber: order.sellerCommercialRegisterNumber,
        sellerRegionCode: order.sellerAddress?.regionCode ?? null,
        sellerCity: order.sellerAddress?.city ?? null,
        sellerAddressLine: order.sellerAddress?.addressLine ?? null,
        buyerTaxNumber: order.buyerTaxNumber,
        placedBy: order.placedBy,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toOrder(row);
  }

  async insertLines(lines: readonly NewOrderLine[]): Promise<readonly OrderLine[]> {
    if (lines.length === 0) return [];
    const rows = await this.db.query
      .insertInto('orderLines')
      .values(
        lines.map((line) => ({
          id: line.id,
          orderId: line.orderId,
          position: line.position,
          offerId: line.offerId,
          quoteId: line.quoteId,
          productId: line.productId,
          categoryId: line.categoryId,
          itemCode: line.itemCode,
          packQuantity: line.packQuantity,
          packUnit: line.packUnit,
          quantity: line.quantity,
          listUnitPrice: line.listUnitPrice.toJSON(),
          unitPrice: line.unitPrice.toJSON(),
          tierMinQuantity: line.tierMinQuantity,
          taxCategory: line.taxCategory,
          vatPercent: line.vatPercent?.toJSON() ?? null,
          vatAmount: line.vatAmount?.toJSON() ?? null,
          commissionPercent: line.commissionPercent.toJSON(),
          commissionAmount: line.commissionAmount.toJSON(),
          commissionSourceKind: line.commissionSource.kind,
          commissionSourceId: line.commissionSource.id,
          unitCost: line.unitCost?.toJSON() ?? null,
          leadTimeDays: line.leadTimeDays,
        })),
      )
      .returningAll()
      .execute();
    const names = lines.flatMap((line) =>
      line.names.map((name) => ({
        orderLineId: line.id,
        languageCode: name.languageCode,
        productName: name.name,
      })),
    );
    if (names.length > 0) {
      await this.db.query.insertInto('orderLineTranslations').values(names).execute();
    }
    const namesByLine = new Map(lines.map((line) => [line.id, line.names]));
    return rows
      .map((row) => toLine(row, namesByLine.get(row.id) ?? []))
      .sort((a, b) => a.position - b.position);
  }

  async insertStatusChange(change: NewStatusChange): Promise<StatusChange> {
    const row = await this.db.query
      .insertInto('statusChanges')
      .values({
        orderId: change.orderId,
        fromStatus: change.fromStatus,
        toStatus: change.toStatus,
        actorKind: change.actorKind,
        changedBy: change.changedBy,
        reason: change.reason,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStatusChange(row);
  }

  async find(orderId: string): Promise<Order | undefined> {
    const row = await this.db.query
      .selectFrom('orders')
      .selectAll()
      .where('id', '=', orderId)
      .executeTakeFirst();
    return row === undefined ? undefined : toOrder(row);
  }

  async updateStatus(
    orderId: string,
    from: OrderStatus,
    to: TargetStatus,
    expectedVersion: number,
  ): Promise<Order | undefined> {
    const row = await this.db.query
      .updateTable('orders')
      .set({ status: to, version: sql`version + 1`, updatedAt: sql`now()` })
      .where('id', '=', orderId)
      .where('status', '=', from)
      .where('version', '=', expectedVersion)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toOrder(row);
  }

  async insertShipment(shipment: NewShipment): Promise<Shipment> {
    const row = await this.db.query
      .insertInto('shipments')
      .values({
        orderId: shipment.orderId,
        courierName: shipment.courierName,
        trackingNumber: shipment.trackingNumber,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toShipment(row);
  }

  async shipmentOf(orderId: string): Promise<Shipment | undefined> {
    const row = await this.db.query
      .selectFrom('shipments')
      .selectAll()
      .where('orderId', '=', orderId)
      .executeTakeFirst();
    return row === undefined ? undefined : toShipment(row);
  }

  async insertOverdueFlag(flag: NewOverdueFlag): Promise<OverdueFlag | undefined> {
    const row = await this.db.query
      .insertInto('overdueFlags')
      .values({
        orderId: flag.orderId,
        kind: flag.kind,
        dueAt: flag.dueAt,
        raisedAt: flag.raisedAt,
      })
      .onConflict((oc) => oc.columns(['orderId', 'kind']).doNothing())
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toOverdueFlag(row);
  }

  async overdueFlagsOf(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly OverdueFlag[]>> {
    const flags = new Map<string, OverdueFlag[]>();
    if (orderIds.length === 0) return flags;
    const rows = await this.db.query
      .selectFrom('overdueFlags')
      .selectAll()
      .where('orderId', 'in', [...orderIds])
      .orderBy('raisedAt')
      .orderBy('id')
      .execute();
    for (const row of rows) {
      const list = flags.get(row.orderId) ?? [];
      list.push(toOverdueFlag(row));
      flags.set(row.orderId, list);
    }
    return flags;
  }

  async lateToAccept(
    now: Date,
    acceptHours: number,
    limit: number,
  ): Promise<readonly OverdueCandidate[]> {
    const dueAt = sql<Date>`${sql.ref('o.placedAt')} + make_interval(hours => ${acceptHours}::int)`;
    const rows = await this.db.query
      .selectFrom('orders as o')
      .selectAll('o')
      .select(dueAt.as('dueAt'))
      .where('o.status', '=', OVERDUE_STATUS.not_accepted)
      .where(dueAt, '<=', now)
      .where((eb) => eb.not(eb.exists(flagOf(eb, 'not_accepted'))))
      .orderBy('o.placedAt')
      .orderBy('o.id')
      .limit(limit)
      .execute();
    return rows.map((row) => ({ order: toOrder(row), dueAt: row.dueAt }));
  }

  async lateToShip(now: Date, limit: number): Promise<readonly OverdueCandidate[]> {
    // The longest lead time of the order's lines, at least a day (domain/lifecycle.ts, shipDueAt).
    const dueAt = sql<Date>`${sql.ref('o.placedAt')} + make_interval(days => greatest(${sql.ref('l.leadTimeDays')}, 1))`;
    const rows = await this.db.query
      .selectFrom('orders as o')
      .innerJoin(
        (eb) =>
          eb
            .selectFrom('orderLines as ol')
            .innerJoin('orders as waiting', 'waiting.id', 'ol.orderId')
            .where('waiting.status', '=', OVERDUE_STATUS.not_shipped)
            .groupBy('ol.orderId')
            .select((line) => ['ol.orderId', line.fn.max('ol.leadTimeDays').as('leadTimeDays')])
            .as('l'),
        (join) => join.onRef('l.orderId', '=', 'o.id'),
      )
      .selectAll('o')
      .select(dueAt.as('dueAt'))
      .where('o.status', '=', OVERDUE_STATUS.not_shipped)
      .where(dueAt, '<=', now)
      .where((eb) => eb.not(eb.exists(flagOf(eb, 'not_shipped'))))
      .orderBy('o.placedAt')
      .orderBy('o.id')
      .limit(limit)
      .execute();
    return rows.map((row) => ({ order: toOrder(row), dueAt: row.dueAt }));
  }

  async deliveredBefore(
    cutoff: Date,
    limit: number,
  ): Promise<readonly { readonly orderId: string; readonly version: number }[]> {
    const rows = await this.db.query
      .selectFrom('orders as o')
      .innerJoin('statusChanges as s', (join) =>
        join.onRef('s.orderId', '=', 'o.id').on('s.toStatus', '=', 'delivered'),
      )
      .select(['o.id', 'o.version'])
      .where('o.status', '=', 'delivered')
      .where('s.createdAt', '<=', cutoff)
      .orderBy('s.createdAt')
      .orderBy('o.id')
      .limit(limit)
      .execute();
    return rows.map((row) => ({ orderId: row.id, version: row.version }));
  }

  async linesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, readonly OrderLine[]>> {
    const lines = new Map<string, OrderLine[]>();
    if (orderIds.length === 0) return lines;
    const rows = await this.db.query
      .selectFrom('orderLines')
      .selectAll()
      .where('orderId', 'in', [...orderIds])
      .orderBy('orderId')
      .orderBy('position')
      .execute();
    for (const line of await this.withNames(rows)) {
      const list = lines.get(line.orderId) ?? [];
      list.push(line);
      lines.set(line.orderId, list);
    }
    return lines;
  }

  async linesById(lineIds: readonly string[]): Promise<ReadonlyMap<string, OrderLine>> {
    if (lineIds.length === 0) return new Map();
    const rows = await this.db.query
      .selectFrom('orderLines')
      .selectAll()
      .where('id', 'in', [...new Set(lineIds)])
      .execute();
    return new Map((await this.withNames(rows)).map((line) => [line.id, line]));
  }

  /** The lines with the product names they froze, in the rows' order. */
  private async withNames(rows: readonly Selectable<OrderLines>[]): Promise<OrderLine[]> {
    const names = new Map<string, LineName[]>();
    if (rows.length > 0) {
      const translations = await this.db.query
        .selectFrom('orderLineTranslations')
        .selectAll()
        .where(
          'orderLineId',
          'in',
          rows.map((row) => row.id),
        )
        .orderBy('languageCode')
        .execute();
      for (const translation of translations) {
        const list = names.get(translation.orderLineId) ?? [];
        list.push({ languageCode: translation.languageCode, name: translation.productName });
        names.set(translation.orderLineId, list);
      }
    }
    return rows.map((row) => toLine(row, names.get(row.id) ?? []));
  }

  async totalsOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, OrderTotals>> {
    const totals = new Map<string, OrderTotals>();
    if (orderIds.length === 0) return totals;
    const rows = await this.db.query
      .selectFrom('orderTotals')
      .selectAll()
      .where('orderId', 'in', [...orderIds])
      .execute();
    for (const row of rows) totals.set(required(row.orderId, 'order_id'), toTotals(row));
    return totals;
  }

  async statusChangesOf(orderId: string): Promise<readonly StatusChange[]> {
    const rows = await this.db.query
      .selectFrom('statusChanges')
      .selectAll()
      .where('orderId', '=', orderId)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    return rows.map(toStatusChange);
  }

  async storeTotalsOn(
    step: 'placed' | 'closed',
    day: string,
  ): Promise<readonly StoreOrderTotals[]> {
    const onDay = (column: RawBuilder<Date>) =>
      sql<boolean>`(${column} at time zone ${CAIRO})::date = ${day}::date`;
    let query = this.db.query
      .selectFrom('orders as o')
      .innerJoin('orderTotals as t', 't.orderId', 'o.id')
      .select([
        'o.sellerId',
        sql<number>`count(*)::integer`.as('orders'),
        sql<string>`sum(t.lines_total)`.as('linesTotal'),
        sql<string>`sum(t.commission_total)`.as('commissionTotal'),
      ])
      .groupBy('o.sellerId');
    query =
      step === 'placed'
        ? query.where(onDay(sql<Date>`o.placed_at`))
        : query.where((eb) =>
            eb.exists(
              eb
                .selectFrom('statusChanges as c')
                .select('c.id')
                .whereRef('c.orderId', '=', 'o.id')
                .where('c.toStatus', '=', 'closed')
                .where(onDay(sql<Date>`c.created_at`)),
            ),
          );
    const rows = await query.execute();
    return rows.map((row) => ({
      sellerId: row.sellerId,
      orders: row.orders,
      linesTotal: Money.of(row.linesTotal),
      commissionTotal: Money.of(row.commissionTotal),
    }));
  }

  async list(filter: StaffOrderFilter): Promise<readonly Order[]> {
    let query = this.db.query
      .selectFrom('orders as o')
      .selectAll('o')
      .orderBy('o.id', 'desc')
      .limit(filter.limit + 1);
    if (filter.organizationId !== undefined) {
      query = query.where('o.organizationId', '=', filter.organizationId);
    }
    if (filter.sellerId !== undefined) query = query.where('o.sellerId', '=', filter.sellerId);
    if (filter.status !== undefined) query = query.where('o.status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('o.id', '<', filter.cursor);
    const placedOn = sql<string>`(${sql.ref('o.placedAt')} at time zone ${CAIRO})::date`;
    if (filter.placedFrom !== undefined) {
      query = query.where(placedOn, '>=', sql<string>`${filter.placedFrom}::date`);
    }
    if (filter.placedTo !== undefined) {
      query = query.where(placedOn, '<=', sql<string>`${filter.placedTo}::date`);
    }
    if (filter.number !== undefined) {
      const number = filter.number;
      query = number.includes('-')
        ? query.where('o.number', '=', number)
        : query.where('o.number', 'like', `${number}-%`);
    }
    const overdue = filter.overdue;
    if (overdue !== undefined) {
      const kinds: readonly OverdueKind[] =
        overdue === 'any' ? ['not_accepted', 'not_shipped'] : [overdue];
      query = query.where((eb) =>
        eb.or(
          kinds.map((kind) =>
            eb.and([eb('o.status', '=', OVERDUE_STATUS[kind]), eb.exists(flagOf(eb, kind))]),
          ),
        ),
      );
    }
    const rows = await query.execute();
    return rows.map(toOrder);
  }
}

/** The flag of `kind` raised for the outer query's order `o`. */
function flagOf(eb: ExpressionBuilder<DB & { o: Orders }, 'o'>, kind: OverdueKind) {
  return eb
    .selectFrom('overdueFlags as f')
    .select('f.id')
    .whereRef('f.orderId', '=', 'o.id')
    .where('f.kind', '=', kind);
}

function status(value: string): OrderStatus {
  if (!isOrderStatus(value)) throw new Error(`Unknown order status ${value}`);
  return value;
}

function required<T>(value: T | null, column: string): T {
  if (value === null) throw new Error(`order_totals.${column} is null`);
  return value;
}

function toOrder(row: Selectable<Orders>): Order {
  if (!isPaymentMethod(row.paymentMethod)) {
    throw new Error(`Unknown payment method ${row.paymentMethod}`);
  }
  return {
    id: row.id,
    number: row.number,
    checkoutId: row.checkoutId,
    checkoutPosition: row.checkoutPosition,
    organizationId: row.organizationId,
    organizationName: row.organizationName,
    sellerId: row.sellerId,
    sellerName: row.sellerName,
    sellerIsPlatform: row.sellerIsPlatform,
    status: status(row.status),
    paymentMethod: row.paymentMethod,
    deliveryFee: Money.of(row.deliveryFee),
    roundingAmount: Money.of(row.roundingAmount),
    shipTo: {
      regionCode: row.shipToRegionCode,
      city: row.shipToCity,
      addressLine: row.shipToAddressLine,
      contactName: row.shipToContactName,
      phone: row.shipToPhone,
    },
    sellerTaxNumber: row.sellerTaxNumber,
    sellerLegalName: row.sellerLegalName,
    sellerCommercialRegisterNumber: row.sellerCommercialRegisterNumber,
    sellerAddress:
      row.sellerRegionCode === null || row.sellerCity === null || row.sellerAddressLine === null
        ? null
        : {
            regionCode: row.sellerRegionCode,
            city: row.sellerCity,
            addressLine: row.sellerAddressLine,
          },
    buyerTaxNumber: row.buyerTaxNumber,
    placedBy: row.placedBy,
    placedAt: row.placedAt,
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

function toLine(row: Selectable<OrderLines>, names: readonly LineName[]): OrderLine {
  if (!isCommissionSourceKind(row.commissionSourceKind)) {
    throw new Error(`Unknown commission source ${row.commissionSourceKind}`);
  }
  if (row.lineTotal === null) throw new Error(`Order line ${row.id} has no line total`);
  return {
    id: row.id,
    orderId: row.orderId,
    position: row.position,
    offerId: row.offerId,
    quoteId: row.quoteId,
    productId: row.productId,
    categoryId: row.categoryId,
    itemCode: row.itemCode,
    packQuantity: row.packQuantity,
    packUnit: row.packUnit,
    quantity: row.quantity,
    listUnitPrice: Money.of(row.listUnitPrice),
    unitPrice: Money.of(row.unitPrice),
    tierMinQuantity: row.tierMinQuantity,
    taxCategory: row.taxCategory,
    vatPercent: row.vatPercent === null ? null : Percent.of(row.vatPercent),
    vatAmount: row.vatAmount === null ? null : Money.of(row.vatAmount),
    commissionPercent: Percent.of(row.commissionPercent),
    commissionAmount: Money.of(row.commissionAmount),
    commissionSource: { kind: row.commissionSourceKind, id: row.commissionSourceId },
    unitCost: row.unitCost === null ? null : Money.of(row.unitCost),
    leadTimeDays: row.leadTimeDays,
    lineTotal: Money.of(row.lineTotal),
    names,
  };
}

function toStatusChange(row: Selectable<StatusChanges>): StatusChange {
  if (!isStatusActorKind(row.actorKind)) throw new Error(`Unknown actor kind ${row.actorKind}`);
  return {
    id: row.id,
    orderId: row.orderId,
    fromStatus: row.fromStatus === null ? null : status(row.fromStatus),
    toStatus: status(row.toStatus),
    actorKind: row.actorKind,
    changedBy: row.changedBy,
    reason: row.reason,
    createdAt: row.createdAt,
  };
}

function toShipment(row: Selectable<Shipments>): Shipment {
  return {
    id: row.id,
    orderId: row.orderId,
    courierName: row.courierName,
    trackingNumber: row.trackingNumber,
    createdAt: row.createdAt,
  };
}

function toOverdueFlag(row: Selectable<OverdueFlags>): OverdueFlag {
  if (!isOverdueKind(row.kind)) throw new Error(`Unknown overdue kind ${row.kind}`);
  return {
    id: row.id,
    orderId: row.orderId,
    kind: row.kind,
    dueAt: row.dueAt,
    raisedAt: row.raisedAt,
  };
}

function toTotals(row: Selectable<OrderTotalsRow>): OrderTotals {
  return {
    linesTotal: Money.of(required(row.linesTotal, 'lines_total')),
    vatTotal: Money.of(required(row.vatTotal, 'vat_total')),
    commissionTotal: Money.of(required(row.commissionTotal, 'commission_total')),
    deliveryFee: Money.of(required(row.deliveryFee, 'delivery_fee')),
    roundingAmount: Money.of(required(row.roundingAmount, 'rounding_amount')),
    totalDue: Money.of(required(row.totalDue, 'total_due')),
    lineCount: required(row.lineCount, 'line_count'),
  };
}
