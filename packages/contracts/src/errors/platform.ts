import { def } from './definition.js';

/** Errors of the Platform module: feature switches, settings and VAT rates. */
export const platform = {
  /** The feature behind this route is switched off; `feature` names the switch. */
  feature_disabled: def<{ feature: string }>(403),
  /** Not one of the tax categories (standard, exempt, reduced). */
  unknown_tax_category: def<{ taxCategory: string }>(422),
  /** A new rate must start after the current period of its category began. */
  tax_rate_not_later: def<{ startsAt: string }>(422),
} as const;
