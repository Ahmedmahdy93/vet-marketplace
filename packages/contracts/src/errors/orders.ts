import { def } from './definition.js';

/** Errors of the Orders module: placing an order from a checkout, moving it through its life, and reading orders. */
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
  /** The order's status does not allow this step, or not for this caller; `status` is the order's, `to` the one asked for. */
  invalid_status_transition: def<{ status: string; to: string }>(409),
  /** A rejection, a cancellation by the seller or staff, a failed delivery and every change staff make need a reason. */
  reason_required: def(422),
  /** An InstaPay order ships once its payment is confirmed. */
  payment_not_confirmed: def(409),
  /** An order has an invoice once it is delivered; `status` is the order's. */
  invoice_not_available: def<{ status: string }>(409),
} as const;
