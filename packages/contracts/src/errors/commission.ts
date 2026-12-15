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
} as const;
