import { def } from './definition.js';

/** Errors of the Commission module: agreements and promo periods now, statements later. */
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
} as const;
