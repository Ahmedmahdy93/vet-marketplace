import { def } from './definition.js';

/**
 * Errors of the Checkout module: carts and checkout. The cart answers the same problems as
 * `issues` on every read, so a buyer sees them before tapping Place order.
 */
export const checkout = {
  /** The cart changed since the buyer saw it; `errors[]` lists every affected line (`lineId`) or seller (`sellerId`). */
  cart_out_of_date: def<{ count: number }>(409),
  /** Checkout of a cart with no lines, also the answer to a second checkout of a cart already ordered. */
  cart_empty: def(409),
  /** A cart holds at most `max` lines. */
  cart_full: def<{ max: number }>(422),
  /** The delivery address is not one of the organization's saved addresses. */
  unknown_address: def(422),
  /** The cart has no delivery address yet, so delivery fees are unknown. */
  address_required: def(422),
  /** A line's price is no longer the one the buyer confirmed. */
  price_changed: def<{ previous: string; current: string }>(409),
  /** A line's product was taken off the catalog. */
  product_unavailable: def(409),
  /** A seller's part of the cart is below the seller's minimum order value. */
  below_min_order_value: def<{ minimum: string; subtotal: string }>(409),
  /** Checkout names no payment method for a seller in the cart. */
  payment_method_missing: def(422),
  /** A payment names a seller that has nothing in the cart. */
  seller_not_in_cart: def(422),
  /** The seller does not take this payment method: InstaPay needs the seller's InstaPay account. */
  payment_method_unavailable: def<{ method: string }>(422),
  /** Buyer verification is on and the organization is not verified yet. */
  buyer_not_verified: def(403),
} as const;
