/**
 * The feature switches of the first release (see "Extensibility" in the architecture doc).
 * A switch is reference data: a changeset inserts it, staff flip it, the code never adds one
 * at run time. Later switches are added here and in a changeset.
 */
export const FEATURE_SWITCH_KEYS = [
  'buyer_verification',
  'sms_otp',
  'quotes',
  'social_login',
] as const;

export type FeatureSwitchKey = (typeof FEATURE_SWITCH_KEYS)[number];

export function isFeatureSwitchKey(value: string): value is FeatureSwitchKey {
  return (FEATURE_SWITCH_KEYS as readonly string[]).includes(value);
}

export interface FeatureSwitch {
  readonly key: FeatureSwitchKey;
  /** Stable id for the switch's events. */
  readonly id: string;
  readonly enabled: boolean;
  readonly description: string;
  /** Grows with every flip; numbers the switch's events. */
  readonly version: number;
  readonly updatedAt: Date;
  /** The staff user who last flipped it; null when untouched since its changeset. */
  readonly updatedBy: string | null;
}
