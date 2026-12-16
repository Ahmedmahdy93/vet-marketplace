import { describe, expect, it } from 'vitest';
import {
  addDays,
  axisDays,
  chartScale,
  daysCovered,
  deskReportsPath,
  heightOf,
  isPresetPeriod,
  largestOf,
  myReportsPath,
  presetPeriod,
  reportHref,
  reportPeriodFrom,
} from '../src/lib/reports/forms';

const SELLER = '0193b0a0-1234-7abc-8def-0123456789ab';
const TODAY = '2026-12-16';

describe('report paths', () => {
  it("opens the store's own reports and staff's copy of them", () => {
    expect(myReportsPath(SELLER)).toBe(`/seller/${SELLER}/reports`);
    expect(deskReportsPath(SELLER)).toBe(`/admin/sellers/${SELLER}/reports`);
  });

  it('links a period', () => {
    expect(reportHref('/seller/x/reports', { from: '2026-12-01', to: '2026-12-16' })).toBe(
      '/seller/x/reports?from=2026-12-01&to=2026-12-16',
    );
  });
});

describe('days', () => {
  it('counts across months, leap days and the year end', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysCovered({ from: '2026-12-16', to: '2026-12-16' })).toBe(1);
    expect(daysCovered({ from: '2026-01-01', to: '2026-12-31' })).toBe(365);
  });

  it('ends every preset today', () => {
    expect(presetPeriod(7, TODAY)).toEqual({ from: '2026-12-10', to: TODAY });
    expect(presetPeriod(30, TODAY)).toEqual({ from: '2026-11-17', to: TODAY });
    expect(isPresetPeriod({ from: '2026-11-17', to: TODAY }, 30, TODAY)).toBe(true);
    expect(isPresetPeriod({ from: '2026-11-17', to: '2026-12-15' }, 30, TODAY)).toBe(false);
  });
});

describe('reportPeriodFrom', () => {
  it('covers the last 30 days by default', () => {
    expect(reportPeriodFrom({}, TODAY)).toEqual({ from: '2026-11-17', to: TODAY });
  });

  it('keeps two real days in order', () => {
    expect(reportPeriodFrom({ from: '2026-10-01', to: '2026-10-31' }, TODAY)).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
  });

  it('counts 30 days up to an early end when the start is missing', () => {
    expect(reportPeriodFrom({ to: '2026-10-31' }, TODAY)).toEqual({
      from: '2026-10-02',
      to: '2026-10-31',
    });
  });

  it('never ends after today, and ignores days that do not exist', () => {
    expect(reportPeriodFrom({ from: '2026-12-01', to: '2027-01-10' }, TODAY)).toEqual({
      from: '2026-12-01',
      to: TODAY,
    });
    expect(reportPeriodFrom({ from: '2026-02-30', to: 'yesterday' }, TODAY)).toEqual({
      from: '2026-11-17',
      to: TODAY,
    });
  });

  it('swaps days given the wrong way round', () => {
    expect(reportPeriodFrom({ from: '2026-12-10', to: '2026-12-01' }, TODAY)).toEqual({
      from: '2026-12-01',
      to: '2026-12-10',
    });
  });

  it('reads a start after today as today', () => {
    expect(reportPeriodFrom({ from: '2027-03-01' }, TODAY)).toEqual({ from: TODAY, to: TODAY });
  });

  it('keeps the last 366 days of a longer period', () => {
    const period = reportPeriodFrom({ from: '2020-01-01', to: '2026-12-01' }, TODAY);
    expect(period).toEqual({ from: '2025-12-01', to: '2026-12-01' });
    expect(daysCovered(period)).toBe(366);
  });
});

describe('chartScale', () => {
  it('rounds the top of the axis up to a round step', () => {
    expect(chartScale('950.00')).toEqual({ top: 1000, ticks: [0, 250, 500, 750, 1000] });
    expect(chartScale('12345.67')).toEqual({ top: 15000, ticks: [0, 5000, 10000, 15000] });
    expect(chartScale('3.20')).toEqual({ top: 4, ticks: [0, 1, 2, 3, 4] });
  });

  it('keeps a step of a fraction of a pound clean', () => {
    expect(chartScale('0.70').ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
  });

  it('draws a flat line when nothing sold', () => {
    expect(chartScale('0.00')).toEqual({ top: 1, ticks: [0] });
  });
});

describe('heightOf and largestOf', () => {
  it('places an amount between the baseline and the top', () => {
    const scale = chartScale('950.00');
    expect(heightOf('0.00', scale)).toBe(0);
    expect(heightOf('500.00', scale)).toBe(0.5);
    expect(heightOf('950.00', scale)).toBe(0.95);
  });

  it('finds the largest day exactly, as decimals', () => {
    expect(largestOf(['10.10', '1000.05', '999.99'])).toBe('1000.05');
    expect(largestOf([])).toBe('0.00');
  });
});

describe('axisDays', () => {
  it('names every day of a short period', () => {
    expect(axisDays(0)).toEqual([]);
    expect(axisDays(1)).toEqual([0]);
    expect(axisDays(4)).toEqual([0, 1, 2, 3]);
  });

  it('names the first, the last and three evenly between', () => {
    expect(axisDays(30)).toEqual([0, 7, 15, 22, 29]);
    expect(axisDays(366)).toEqual([0, 91, 183, 274, 365]);
  });
});
