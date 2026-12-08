import { def } from './catalog.js';

/** Errors of the Platform module: feature switches and settings. */
export const platform = {
  /** The feature behind this route is switched off; `feature` names the switch. */
  feature_disabled: def<{ feature: string }>(403),
} as const;
