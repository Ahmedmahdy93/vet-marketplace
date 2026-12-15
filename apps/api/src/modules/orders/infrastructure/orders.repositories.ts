import { Money, Percent } from '@vet/money';
import type { Selectable } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewOrder,
  NewOrderLine,
  NewStatusChange,
  OrderFilter,
  OrdersRepository,
} from '../application/ports.js';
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
  StatusChanges,
} from './database.types.js';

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

  listForOrganization(organizationId: string, filter: OrderFilter): Promise<readonly Order[]> {
    return this.list('organizationId', organizationId, filter);
  }

  listForSeller(sellerId: string, filter: OrderFilter): Promise<readonly Order[]> {
    return this.list('sellerId', sellerId, filter);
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
    for (const row of rows) {
      const list = lines.get(row.orderId) ?? [];
      list.push(toLine(row, names.get(row.id) ?? []));
      lines.set(row.orderId, list);
    }
    return lines;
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

  private async list(
    column: 'organizationId' | 'sellerId',
    id: string,
    filter: OrderFilter,
  ): Promise<readonly Order[]> {
    let query = this.db.query
      .selectFrom('orders')
      .selectAll()
      .where(column, '=', id)
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toOrder);
  }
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
