import { DomainError } from '@vet/contracts';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  cairoDay,
  daysCovered,
  daysOf,
  MAX_REPORT_DAYS,
  monthBefore,
  reportPeriod,
} from './report-period.js';

describe('cairoDay', () => {
  it('is the calendar day in Cairo, not in UTC', () => {
    expect(cairoDay(new Date('2026-12-15T22:30:00Z'))).toBe('2026-12-16');
    // Summer time: Cairo is three hours ahead.
    expect(cairoDay(new Date('2026-07-15T21:30:00Z'))).toBe('2026-07-16');
    expect(cairoDay(new Date('2026-07-15T20:30:00Z'))).toBe('2026-07-15');
  });
});

describe('reportPeriod', () => {
  const today = '2026-12-16';

  it('defaults to the last 30 days up to today', () => {
    expect(reportPeriod({}, today)).toEqual({ from: '2026-11-17', to: '2026-12-16' });
    expect(daysCovered(reportPeriod({}, today))).toBe(30);
  });

  it('takes the days asked for, and 30 days up to the last one when only that is given', () => {
    expect(reportPeriod({ from: '2026-12-01', to: '2026-12-01' }, today)).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
    });
    expect(reportPeriod({ to: '2026-03-01' }, today)).toEqual({
      from: '2026-01-31',
      to: '2026-03-01',
    });
    expect(reportPeriod({ from: '2026-12-10' }, today)).toEqual({
      from: '2026-12-10',
      to: '2026-12-16',
    });
  });

  it('refuses a period that starts after it ends or passes 366 days', () => {
    for (const asked of [
      { from: '2026-12-02', to: '2026-12-01' },
      { from: '2025-12-15', to: '2026-12-16' },
    ]) {
      expect(() => reportPeriod(asked, today)).toThrow(DomainError);
      try {
        reportPeriod(asked, today);
      } catch (error) {
        expect(error).toMatchObject({
          code: 'analytics.invalid_period',
          params: { maxDays: MAX_REPORT_DAYS },
        });
      }
    }
    // A leap year fits.
    expect(daysCovered(reportPeriod({ from: '2028-01-01', to: '2028-12-31' }, today))).toBe(366);
  });
});

describe('daysOf, addDays and monthBefore', () => {
  it('walks calendar days across months and years', () => {
    expect(daysOf({ from: '2026-12-30', to: '2027-01-02' })).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(monthBefore('2027-01-05')).toBe('2026-12');
    expect(monthBefore('2026-12-16')).toBe('2026-11');
  });
});
