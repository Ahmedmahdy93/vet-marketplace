import type { OrdersRepository, StoreOrderTotals } from './ports.js';

/**
 * Orders' own totals per store and Cairo day, for Analytics' nightly check (architecture doc,
 * "Analytics": daily totals are checked against Orders); bind a port with
 * `useExisting: OrderStatistics`. Lines' totals without delivery fees, and the commission stored
 * on the lines.
 */
export class OrderStatistics {
  constructor(private readonly orders: OrdersRepository) {}

  /** The orders placed on the Cairo day `day`, `yyyy-mm-dd`, per store. */
  placedOn(day: string): Promise<readonly StoreOrderTotals[]> {
    return this.orders.storeTotalsOn('placed', day);
  }

  /** The orders closed on the Cairo day `day`, per store. */
  closedOn(day: string): Promise<readonly StoreOrderTotals[]> {
    return this.orders.storeTotalsOn('closed', day);
  }
}
