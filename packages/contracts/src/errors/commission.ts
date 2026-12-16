import { def } from './definition.js';

/** Errors of the Commission module: agreements, promo periods and the monthly statements. */
export const commission = {
  /** A period starts now or later; past commission is never rewritten. */
  start_in_past: def(422),
  /** A promo period must end after it starts. */
  end_before_start: def(422),
  /** The period has already ended, so nothing about it can change. */
  period_closed: def(409),
  /** Another period of the seller (and category) covers that time. */
  period_overlaps: def(409),
  /** Not a live product category. */
  unknown_category: def(422),
  /** Statements are issued for a Cairo month that has ended, never the running one. */
  month_not_over: def<{ month: string }>(422),
  /** Not an amount the step takes: a payment is above zero, a correction not zero, both in whole piastres. */
  invalid_amount: def(422),
  /** A payment is at most what the statement still asks for. */
  payment_too_large: def<{ balance: string }>(422),
  /** Nothing is due on the statement, so no payment is recorded against it. */
  statement_settled: def(409),
  /** Only a payment is reversed, never a reversal. */
  payment_not_reversible: def(409),
  /** That payment was reversed already. */
  payment_already_reversed: def(409),
  /** The day the money arrived is today or earlier. */
  invalid_received_on: def(422),
  /** The platform's own store gets no statements, so nothing is adjusted for it. */
  own_store_not_billed: def(409),
} as const;
