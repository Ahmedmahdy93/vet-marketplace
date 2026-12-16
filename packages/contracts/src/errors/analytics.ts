import { def } from './definition.js';

/** Errors of the Analytics module: the reports stores and staff read. */
export const analytics = {
  /** A report's period starts after it ends, or is longer than `maxDays` days. */
  invalid_period: def<{ maxDays: number }>(422),
} as const;
