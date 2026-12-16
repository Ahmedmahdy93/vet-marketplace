import { Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  applySettingsChange,
  changedSettings,
  settingsSnapshot,
  type SettingsValues,
} from './settings.js';

const launch: SettingsValues = {
  defaultCommissionPercent: Percent.of('5'),
  promoMonths: 3,
  claimWindowDays: 7,
  settlementGraceDays: 7,
  orderAcceptHours: 24,
  settlementDueDays: 10,
};

describe('platform settings', () => {
  it('lists the settings a change alters, in order, and ignores equal values', () => {
    expect(changedSettings(launch, {})).toEqual([]);
    expect(
      changedSettings(launch, { defaultCommissionPercent: Percent.of('5.00'), promoMonths: 3 }),
    ).toEqual([]);
    expect(
      changedSettings(launch, {
        settlementGraceDays: 10,
        defaultCommissionPercent: Percent.of('4.5'),
        claimWindowDays: undefined,
        orderAcceptHours: 12,
        settlementDueDays: 15,
      }),
    ).toEqual([
      'defaultCommissionPercent',
      'settlementGraceDays',
      'orderAcceptHours',
      'settlementDueDays',
    ]);
  });

  it('applies a change and snapshots values for the audit log', () => {
    const next = applySettingsChange(launch, { promoMonths: 0 });
    expect(next.promoMonths).toBe(0);
    expect(next.defaultCommissionPercent.eq(launch.defaultCommissionPercent)).toBe(true);
    expect(settingsSnapshot(next, ['defaultCommissionPercent', 'promoMonths'])).toEqual({
      defaultCommissionPercent: '5.00',
      promoMonths: 0,
    });
  });
});
