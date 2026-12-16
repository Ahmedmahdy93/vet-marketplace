import { DomainError } from '@vet/contracts';
import {
  openFlag,
  type OverdueFlag,
  type Shipment,
  shipsAfterPayment,
} from '../domain/lifecycle.js';
import type { Order, OrderLine, OrderTotals, StatusChange } from '../domain/order.js';
import type { OrderFilter, OrdersRepository, PaymentCheck, StaffOrderFilter } from './ports.js';

export interface OrderSummary {
  readonly order: Order;
  readonly totals: OrderTotals;
  /** The late flag raised for the status the order is in now, if any. */
  readonly overdue: OverdueFlag | null;
}

export interface OrderView extends OrderSummary {
  readonly lines: readonly OrderLine[];
  readonly statusChanges: readonly StatusChange[];
  /** Recorded when the order shipped. */
  readonly shipment: Shipment | null;
  /** True while an InstaPay order waits for its payment's confirmation; it cannot ship until then. */
  readonly awaitingPayment: boolean;
}

export interface OrderPage {
  readonly items: readonly OrderSummary[];
  /** The cursor of the next page, or null on the last one. */
  readonly nextCursor: string | null;
}

/**
 * Reading orders from each side (architecture doc, "Who is calling"): a buyer organization sees
 * its orders, a seller's team sees the store's, and staff read every order at the orders desk.
 * An order that belongs to another organization or seller answers 404, as if it did not exist.
 */
export class OrderReads {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly payments: PaymentCheck,
  ) {}

  async listForOrganization(organizationId: string, filter: OrderFilter): Promise<OrderPage> {
    return this.page(await this.orders.list({ ...filter, organizationId }), filter.limit);
  }

  async listForSeller(sellerId: string, filter: OrderFilter): Promise<OrderPage> {
    return this.page(await this.orders.list({ ...filter, sellerId }), filter.limit);
  }

  async listForStaff(filter: StaffOrderFilter): Promise<OrderPage> {
    return this.page(await this.orders.list(filter), filter.limit);
  }

  async forOrganization(organizationId: string, orderId: string): Promise<OrderView> {
    const order = await this.orders.find(orderId);
    if (order?.organizationId !== organizationId) throw new DomainError('common.not_found');
    return this.view(order);
  }

  async forSeller(sellerId: string, orderId: string): Promise<OrderView> {
    const order = await this.orders.find(orderId);
    if (order?.sellerId !== sellerId) throw new DomainError('common.not_found');
    return this.view(order);
  }

  async forStaff(orderId: string): Promise<OrderView> {
    const order = await this.orders.find(orderId);
    if (order === undefined) throw new DomainError('common.not_found');
    return this.view(order);
  }

  private async page(rows: readonly Order[], limit: number): Promise<OrderPage> {
    const orders = rows.slice(0, limit);
    const ids = orders.map((order) => order.id);
    const totals = await this.orders.totalsOf(ids);
    const flags = await this.orders.overdueFlagsOf(ids);
    const last = orders.at(-1);
    return {
      items: orders.map((order) => ({
        order,
        totals: requireTotals(totals, order.id),
        overdue: openFlag(order, flags.get(order.id) ?? []),
      })),
      nextCursor: rows.length > limit && last !== undefined ? last.id : null,
    };
  }

  private async view(order: Order): Promise<OrderView> {
    const lines = await this.orders.linesOf([order.id]);
    const totals = await this.orders.totalsOf([order.id]);
    const flags = await this.orders.overdueFlagsOf([order.id]);
    return {
      order,
      lines: lines.get(order.id) ?? [],
      totals: requireTotals(totals, order.id),
      overdue: openFlag(order, flags.get(order.id) ?? []),
      statusChanges: await this.orders.statusChangesOf(order.id),
      shipment: (await this.orders.shipmentOf(order.id)) ?? null,
      awaitingPayment: shipsAfterPayment(order) && !(await this.payments.isConfirmed(order.id)),
    };
  }
}

function requireTotals(totals: ReadonlyMap<string, OrderTotals>, orderId: string): OrderTotals {
  const found = totals.get(orderId);
  if (found === undefined) throw new Error(`Order ${orderId} has no totals row`);
  return found;
}
