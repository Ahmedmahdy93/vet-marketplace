import type { OrderLine, OrderStatus } from '../domain/order.js';
import type { OrdersRepository } from './ports.js';

/**
 * An order with its lines as a module that refers to lines reads it (Claims): who bought and who
 * sold, the names the order froze, its status and when its delivery was recorded. No address, no
 * tax numbers, no totals.
 */
export interface OrderWithLines {
  readonly orderId: string;
  /** Such as 1042-1. */
  readonly number: string;
  readonly status: OrderStatus;
  readonly organizationId: string;
  /** The buyer's name as it was when the order was placed. */
  readonly organizationName: string;
  readonly sellerId: string;
  /** The store's name as it was when the order was placed. */
  readonly sellerName: string;
  readonly sellerIsPlatform: boolean;
  /** When the delivery was recorded; null for an order not delivered. */
  readonly deliveredAt: Date | null;
  /** By position, with the product names in every language the order froze. */
  readonly lines: readonly OrderLine[];
}

/** Orders' lines for another module; bind a port with `useExisting: OrderLineDirectory`. */
export class OrderLineDirectory {
  constructor(private readonly orders: OrdersRepository) {}

  /** Undefined for an order that does not exist. */
  async find(orderId: string): Promise<OrderWithLines | undefined> {
    const order = await this.orders.find(orderId);
    if (order === undefined) return undefined;
    const delivered = (await this.orders.statusChangesOf(orderId)).findLast(
      (change) => change.toStatus === 'delivered',
    );
    return {
      orderId: order.id,
      number: order.number,
      status: order.status,
      organizationId: order.organizationId,
      organizationName: order.organizationName,
      sellerId: order.sellerId,
      sellerName: order.sellerName,
      sellerIsPlatform: order.sellerIsPlatform,
      deliveredAt: delivered?.createdAt ?? null,
      lines: (await this.orders.linesOf([orderId])).get(orderId) ?? [],
    };
  }

  /** Lines by id with their names, whatever order they are on; an unknown id is left out. */
  lines(lineIds: readonly string[]): Promise<ReadonlyMap<string, OrderLine>> {
    return this.orders.linesById(lineIds);
  }
}
