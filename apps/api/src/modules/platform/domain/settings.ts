import { Percent } from '@vet/money';

/** The id of the settings aggregate in events: the row is a singleton, so the id is fixed. */
export const SETTINGS_AGGREGATE_ID = '00000000-0000-7000-8000-000000000001';

/** How the audit log names the settings row (`platform.settings`, id 1). */
export const SETTINGS_ENTITY_ID = '1';

export const SETTING_KEYS = [
  'defaultCommissionPercent',
  'promoMonths',
  'claimWindowDays',
  'settlementGraceDays',
  'orderAcceptHours',
  'settlementDueDays',
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

/**
 * The typed platform settings (see "Core tables" in the architecture doc): one row, one column
 * per setting, read by Commission and Settlements, Orders, Claims and Sellers through Platform's
 * interface.
 * A new setting is a column, a migration and a line here.
 */
export interface SettingsValues {
  /** The commission a new seller's agreement starts from: "5.00" is 5%. */
  readonly defaultCommissionPercent: Percent;
  /** Commission-free months a new seller gets; 0 ends the launch promotion. */
  readonly promoMonths: number;
  /** Days after delivery in which a buyer can open a defect claim. */
  readonly claimWindowDays: number;
  /** Days after a settlement's due date before it counts as overdue. */
  readonly settlementGraceDays: number;
  /** Hours a seller has to accept or reject a new order before the orders desk flags it. */
  readonly orderAcceptHours: number;
  /** Days after a monthly statement is issued by which the seller pays it: its due date. */
  readonly settlementDueDays: number;
}

export interface PlatformSettings extends SettingsValues {
  /** Grows with every change: the optimistic lock, and the audit event's sequence number. */
  readonly version: number;
  readonly updatedAt: Date;
  /** The admin who last changed a setting; null while the launch values stand. */
  readonly updatedBy: string | null;
}

/** What an admin may change; a missing value keeps the current one. */
export interface SettingsChange {
  readonly defaultCommissionPercent?: Percent | undefined;
  readonly promoMonths?: number | undefined;
  readonly claimWindowDays?: number | undefined;
  readonly settlementGraceDays?: number | undefined;
  readonly orderAcceptHours?: number | undefined;
  readonly settlementDueDays?: number | undefined;
}

/** The settings `change` would alter, in the settings' order; empty when it changes nothing. */
export function changedSettings(current: SettingsValues, change: SettingsChange): SettingKey[] {
  return SETTING_KEYS.filter((key) => differs(current, change, key));
}

function differs(current: SettingsValues, change: SettingsChange, key: SettingKey): boolean {
  switch (key) {
    case 'defaultCommissionPercent':
      return (
        change.defaultCommissionPercent !== undefined &&
        !change.defaultCommissionPercent.eq(current.defaultCommissionPercent)
      );
    case 'promoMonths':
      return change.promoMonths !== undefined && change.promoMonths !== current.promoMonths;
    case 'claimWindowDays':
      return (
        change.claimWindowDays !== undefined && change.claimWindowDays !== current.claimWindowDays
      );
    case 'settlementGraceDays':
      return (
        change.settlementGraceDays !== undefined &&
        change.settlementGraceDays !== current.settlementGraceDays
      );
    case 'orderAcceptHours':
      return (
        change.orderAcceptHours !== undefined &&
        change.orderAcceptHours !== current.orderAcceptHours
      );
    case 'settlementDueDays':
      return (
        change.settlementDueDays !== undefined &&
        change.settlementDueDays !== current.settlementDueDays
      );
  }
}

/** `values` with `change` applied. */
export function applySettingsChange(
  values: SettingsValues,
  change: SettingsChange,
): SettingsValues {
  return {
    defaultCommissionPercent: change.defaultCommissionPercent ?? values.defaultCommissionPercent,
    promoMonths: change.promoMonths ?? values.promoMonths,
    claimWindowDays: change.claimWindowDays ?? values.claimWindowDays,
    settlementGraceDays: change.settlementGraceDays ?? values.settlementGraceDays,
    orderAcceptHours: change.orderAcceptHours ?? values.orderAcceptHours,
    settlementDueDays: change.settlementDueDays ?? values.settlementDueDays,
  };
}

/** The listed settings as the audit log shows them: percents as strings. */
export function settingsSnapshot(
  values: SettingsValues,
  keys: readonly SettingKey[],
): Record<string, string | number> {
  const snapshot: Record<string, string | number> = {};
  for (const key of keys) {
    const value = values[key];
    snapshot[key] = value instanceof Percent ? value.toJSON() : value;
  }
  return snapshot;
}
