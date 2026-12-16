/**
 * Public interface of the Orders module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { OrdersModule } from './orders.module.js';
/** Placing one seller's order from a checkout, inside the checkout's transaction; bind a port with `useExisting: OrderPlacement`. */
export {
  OrderPlacement,
  type PlaceOrderInput,
  type PlaceOrderLineInput,
  type PlacedOrder,
} from './application/order-placement.js';
/** Reading orders from the buyer's or the seller's side; bind a port with `useExisting: OrderReads`. */
export {
  OrderReads,
  type OrderPage,
  type OrderSummary,
  type OrderView,
} from './application/order-reads.js';
/** Who an order concerns (buyer, the member who placed it, store and their names), for messages; bind a port with `useExisting: OrderDirectory`. */
export { OrderDirectory, type OrderParties } from './application/order-directory.js';
/** An order's lines, status and delivery time, for a module that refers to lines (Claims); bind a port with `useExisting: OrderLineDirectory`. */
export { OrderLineDirectory, type OrderWithLines } from './application/order-lines.js';
/** Orders' totals per store and Cairo day, for Analytics' nightly check; bind a port with `useExisting: OrderStatistics`. */
export { OrderStatistics } from './application/order-statistics.js';
export type { StoreOrderTotals } from './application/ports.js';
export type {
  Order,
  OrderLine,
  OrderStatus,
  OrderTotals,
  PaymentMethod,
  ShipTo,
  StatusChange,
} from './domain/order.js';
export type { OverdueFlag, OverdueKind, Shipment } from './domain/lifecycle.js';
