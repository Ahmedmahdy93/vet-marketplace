import { Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import { cairoDate, openPeriod, rateOn, type TaxRate } from './tax-rate.js';

function rate(startsAt: string, endsAt: string | null, percent: string): TaxRate {
  return {
    id: startsAt,
    taxCategory: 'standard',
    vatPercent: Percent.of(percent),
    startsAt,
    endsAt,
    createdAt: new Date('2026-12-08T10:00:00Z'),
    createdBy: null,
  };
}

describe('rateOn', () => {
  const rates = [rate('2017-07-01', '2027-01-01', '14.00'), rate('2027-01-01', null, '15.00')];

  it('picks the period that covers the day, start included and end excluded', () => {
    expect(rateOn(rates, 'standard', '2026-12-31')?.vatPercent.toJSON()).toBe('14.00');
    expect(rateOn(rates, 'standard', '2027-01-01')?.vatPercent.toJSON()).toBe('15.00');
    expect(rateOn(rates, 'standard', '2017-07-01')?.vatPercent.toJSON()).toBe('14.00');
  });

  it('finds nothing before the first period or for another category', () => {
    expect(rateOn(rates, 'standard', '2017-06-30')).toBeUndefined();
    expect(rateOn(rates, 'exempt', '2026-12-31')).toBeUndefined();
  });

  it('knows the open period', () => {
    expect(openPeriod(rates, 'standard')?.startsAt).toBe('2027-01-01');
    expect(openPeriod(rates, 'reduced')).toBeUndefined();
  });
});

describe('cairoDate', () => {
  it('turns an instant into the Cairo calendar day', () => {
    expect(cairoDate(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
    expect(cairoDate(new Date('2026-12-31T21:30:00Z'))).toBe('2026-12-31');
  });
});
