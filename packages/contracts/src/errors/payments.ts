import { def } from './definition.js';

/**
 * Errors of the Payments module: a payment per order, the buyer's InstaPay proofs, the seller's
 * or staff's confirmation, refunds, and the sellers' InstaPay accounts.
 */
export const payments = {
  /** The payment's status does not allow this step; `status` is the payment's, `to` the step asked for. */
  invalid_status_transition: def<{ status: string; to: string }>(409),
  /** A marketplace seller's cash on delivery is confirmed by marking the order delivered. */
  cod_confirmed_by_delivery: def(409),
  /** Staff confirm, review and refund the platform store's payments only; a marketplace seller handles its own. */
  not_own_stock: def(409),
  /** Proofs go with InstaPay payments not confirmed yet; `method` and `status` are the payment's. */
  proof_not_expected: def<{ method: string; status: string }>(409),
  /** The proof was accepted or rejected already. */
  proof_not_open: def(409),
  /** A payment takes at most `max` proofs. */
  too_many_proofs: def<{ max: number }>(422),
  /** A proof needs the transfer's reference, a file of it, or both. */
  proof_empty: def(422),
  /** The proof's file is not in the bucket: the upload did not finish. */
  proof_upload_missing: def(422),
  /** The uploaded file belongs to another proof already. */
  proof_already_attached: def(409),
  /** The seller has no InstaPay account, so its orders cannot be paid by InstaPay. */
  instapay_unavailable: def(422),
  /** Neither an InstaPay payment address (name@instapay) nor an Egyptian mobile number. */
  invalid_instapay_address: def(422),
} as const;
