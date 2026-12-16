import { def } from './definition.js';

/** Errors of the Orders module: placing an order from a checkout, and reading orders. */
export const orders = {
  /** A checkout tried to place an order with no lines. */
  empty_order: def(422),
  /** Two lines name the same offer; `errors[]` points at the repeats. */
  duplicate_offer: def(422),
  /** The buyer organization is unknown. */
  unknown_organization: def(422),
  /** The address is not one of the organization's. */
  unknown_address: def(422),
  /** The seller is unknown. */
  unknown_seller: def(422),
  /** A line names a product the catalog does not have; `errors[]` points at each. */
  unknown_product: def(422),
} as const;
