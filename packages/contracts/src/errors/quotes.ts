import { def } from './definition.js';

/**
 * Errors of the Quotes module: a buyer's request for quote to one or more stores, each store's
 * quote on its own offers, and turning a quote into an order.
 */
export const quotes = {
  /** A request names a product the catalog does not sell (not published, or taken off). */
  unknown_product: def(422),
  /** A request names a product twice, or a quote prices an item twice. */
  duplicate_item: def(422),
  /** A request asks the same store twice. */
  duplicate_seller: def(422),
  /** The delivery address is not one of the organization's saved addresses. */
  unknown_address: def(422),
  /** A store asked is not selling, or has no offer on the products that delivers to the address's governorate. */
  seller_not_available: def(422),
  /** No quote on the request waits for anyone any more. */
  request_not_open: def(409),
  /** The quote's status does not allow this step; `status` is the quote's. */
  quote_not_open: def<{ status: string }>(409),
  /** The time to accept the quote ended. */
  quote_expired: def(409),
  /** The store's time to answer the request ended. */
  answer_window_closed: def(409),
  /** A line names an item the request does not have. */
  unknown_item: def(422),
  /** A line's offer is not the store's own live offer on the item's product delivering to the request's governorate. */
  invalid_offer: def(422),
  /** A quoted price is above the store's own price for that many packs, `listPrice` a pack. */
  price_above_list: def<{ listPrice: string }>(422),
  /** An amount is not pounds with at most two decimals, or a price is not above zero. */
  invalid_amount: def(422),
  /** The quote must stay valid until a time in the future at most `maxDays` days ahead. */
  invalid_validity: def<{ maxDays: number }>(422),
  /** Something a quote depends on changed since it was made; `errors[]` lists each line by `itemId`. */
  quote_out_of_date: def<{ count: number }>(409),
  /** A quoted product was taken off the catalog. */
  product_unavailable: def(409),
  /** The address the request was made for was removed or is now in another governorate. */
  address_changed: def(409),
  /** The store does not take this payment method: InstaPay needs the store's InstaPay account. */
  payment_method_unavailable: def<{ method: string }>(422),
  /** Buyer verification is on and the organization is not verified yet. */
  buyer_not_verified: def(403),
} as const;
