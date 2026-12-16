import { DomainError } from '@vet/contracts';
import type { Order, OrderLine, OrderTotals, StatusChange } from '../domain/order.js';
import type { OrderFilter, OrdersRepository } from './ports.js';

export interface OrderSummary {
  readonly order: Order;
  readonly totals: OrderTotals;
}

export interface OrderView extends OrderSummary {
  readonly lines: readonly OrderLine[];
  readonly statusChanges: readonly StatusChange[];
}

export interface OrderPage {
  readonly items: readonly OrderSummary[];
  /** The cursor of the next page, or null on the last one. */
  readonly nextCursor: string | null;
}

/**
 * Reading orders from each side (architecture doc, "Who is calling"): a buyer organization sees
 * its orders, a seller's team sees the store's. An order that belongs to another organization or
 * seller answers 404, as if it did not exist. Staff read everything through the orders desk
 * (Phase 7 PR 4).
 */
export class OrderReads {
  constructor(private readonly orders: OrdersRepository) {}

  async listForOrganization(organizationId: string, filter: OrderFilter): Promise<OrderPage> {
    return this.page(await this.orders.listForOrganization(organizationId, filter), filter.limit);
  }

  async listForSeller(sellerId: string, filter: OrderFilter): Promise<OrderPage> {
    return this.page(await this.orders.listForSeller(sellerId, filter), filter.limit);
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

  private async page(rows: readonly Order[], limit: number): Promise<OrderPage> {
    const orders = rows.slice(0, limit);
    const totals = await this.orders.totalsOf(orders.map((order) => order.id));
    const last = orders.at(-1);
    return {
      items: orders.map((order) => ({ order, totals: requireTotals(totals, order.id) })),
      nextCursor: rows.length > limit && last !== undefined ? last.id : null,
    };
  }

  private async view(order: Order): Promise<OrderView> {
    const lines = await this.orders.linesOf([order.id]);
    const totals = await this.orders.totalsOf([order.id]);
    const statusChanges = await this.orders.statusChangesOf(order.id);
    return {
      order,
      lines: lines.get(order.id) ?? [],
      totals: requireTotals(totals, order.id),
      statusChanges,
    };
  }
}

function requireTotals(totals: ReadonlyMap<string, OrderTotals>, orderId: string): OrderTotals {
  const found = totals.get(orderId);
  if (found === undefined) throw new Error(`Order ${orderId} has no totals row`);
  return found;
}
