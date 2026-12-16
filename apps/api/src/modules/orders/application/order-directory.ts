import type { OrdersRepository } from './ports.js';

/**
 * Who an order concerns, for a module that writes to them (Notifications): the organization that
 * bought it and the member who placed it, the store that sells it, and the names both had when it
 * was placed. No address, no tax numbers, no lines.
 */
export interface OrderParties {
  readonly orderId: string;
  /** Such as 1042-1. */
  readonly number: string;
  readonly organizationId: string;
  /** The buyer's name as it was when the order was placed. */
  readonly organizationName: string;
  /** The member who checked out. */
  readonly placedBy: string;
  readonly sellerId: string;
  /** The store's name as it was when the order was placed. */
  readonly sellerName: string;
  readonly sellerIsPlatform: boolean;
}

/** Answers who an order concerns; bind a port with `useExisting: OrderDirectory`. */
export class OrderDirectory {
  constructor(private readonly orders: OrdersRepository) {}

  /** Undefined for an order that does not exist. */
  async find(orderId: string): Promise<OrderParties | undefined> {
    const order = await this.orders.find(orderId);
    if (order === undefined) return undefined;
    return {
      orderId: order.id,
      number: order.number,
      organizationId: order.organizationId,
      organizationName: order.organizationName,
      placedBy: order.placedBy,
      sellerId: order.sellerId,
      sellerName: order.sellerName,
      sellerIsPlatform: order.sellerIsPlatform,
    };
  }
}
