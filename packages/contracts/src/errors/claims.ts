import { def } from './definition.js';

/**
 * Errors of the Claims module: a buyer's claim on defective or expired packs of a delivered order,
 * the store's answer, the buyer's dispute and staff's decision.
 */
export const claims = {
  /** Claims are for delivered orders; `status` is the order's. */
  order_not_delivered: def<{ status: string }>(409),
  /** The claim window ended: claims are opened within `days` days of the delivery. */
  claim_window_closed: def<{ days: number }>(409),
  /** The line is not one of the order's lines. */
  unknown_line: def(422),
  /** More packs than were delivered and not claimed already; `available` can still be claimed. */
  quantity_too_large: def<{ available: number }>(422),
  /** Another claim on the same order line is still in progress. */
  claim_in_progress: def(409),
  /** A photo is not in the bucket: the upload did not finish or the key is wrong. */
  photo_upload_missing: def(422),
  /** A photo is attached to a claim already. */
  photo_already_attached: def(409),
  /** The claim's status does not allow this step; `status` is the claim's. */
  claim_not_open: def<{ status: string }>(409),
  /** The store has `days` days to answer before the buyer can ask staff to step in. */
  answer_window_open: def<{ days: number }>(409),
  /** The time to dispute the store's answer ended: `days` days after it. */
  dispute_window_closed: def<{ days: number }>(409),
  /** A refund is not pounds with at most two decimals, or not above zero. */
  invalid_amount: def(422),
  /** A refund is more than the packs claimed at the price paid, `maximum` pounds. */
  refund_too_large: def<{ maximum: string }>(422),
} as const;
