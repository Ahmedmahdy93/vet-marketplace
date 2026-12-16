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
  /** Receipts record the platform's own stock; the offer belongs to a marketplace seller. */
  not_own_stock: def(409),
  /** A unit cost that is negative or has more than two decimals. */
  invalid_cost: def(422),
  /** A CSV row names a product no published product matches. */
  unknown_product: def<{ value: string }>(422),
  /** A CSV row names a product by a name more than one product carries. */
  ambiguous_product: def<{ value: string }>(422),
  /** The offers file had rows that could not be imported; `errors[]` names each. */
  import_invalid: def<{ count: number }>(422),
  /** No file was uploaded under the key. */
  import_upload_missing: def(422),
  /** The file is not UTF-8 CSV. */
  import_unreadable: def(422),
  /** The file has no header line. */
  import_empty: def(422),
  /** A column the offers file does not take. */
  import_unknown_column: def<{ column: string }>(422),
  /** A column appears twice. */
  import_duplicate_column: def<{ column: string }>(422),
  /** More rows than one import takes. */
  import_too_large: def<{ max: number }>(422),
  /** Checkout asked for more packs than the seller has available; `errors[]` names each short line. */
  insufficient_stock: def<{ count: number }>(409),
  /** One short line of a reservation: how many packs are available right now. */
  only_available: def<{ available: number }>(409),
  /** The offer was paused or withdrawn, or its seller cannot sell right now. */
  offer_unavailable: def(409),
  /** The seller does not deliver to the governorate of the delivery address. */
  not_delivered_here: def(409),
  /** Fewer packs than the offer's minimum order quantity. */
  below_min_quantity: def<{ minQuantity: number }>(422),
} as const;
