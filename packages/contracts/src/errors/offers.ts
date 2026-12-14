import { def } from './definition.js';

/** Errors of the Offers module: seller offers on products, price tiers and stock. */
export const offers = {
  /** The seller already has a live (not withdrawn) offer on this product. */
  offer_already_exists: def(409),
  /** A tier must cost less per unit than the offer's unit price and than every smaller tier. */
  invalid_price_tiers: def<{ minQuantity: number }>(422),
  /** Two tiers start at the same quantity. */
  duplicate_price_tier: def<{ minQuantity: number }>(422),
  /** A price that is not above zero or has more than two decimals. */
  invalid_price: def<{ field: string }>(422),
  /** The latest expiry date is before the earliest. */
  invalid_expiry: def(422),
  /** Not one of Egypt's active governorate codes. */
  unknown_region: def(422),
  /** Only an active seller (approved, not suspended or closed) can list offers. */
  seller_not_active: def<{ status: string }>(409),
  /** The product is unknown, not published or deleted. */
  product_not_available: def(422),
  /** A withdrawn offer cannot be changed. */
  offer_withdrawn: def(409),
  /** The command does not apply to the offer's current status. */
  invalid_status_change: def<{ command: string; status: string }>(409),
  /** The count on hand changed since the seller read it (compare-and-set). */
  stock_changed: def<{ onHand: number }>(409),
  /** The count on hand cannot go below what buyers have reserved. */
  stock_below_reserved: def<{ reserved: number }>(422),
} as const;
