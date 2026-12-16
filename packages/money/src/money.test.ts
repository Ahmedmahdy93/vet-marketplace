import { describe, expect, it } from 'vitest';
import { formatPrice } from './format.js';
import { Money, MoneyError } from './money.js';
import { Percent } from './percent.js';

const m = Money.of;
/** Intl uses non-breaking spaces; tests read easier with plain ones. */
const plain = (text: string): string => text.replace(/\u00a0/g, ' ');

describe('Money.of', () => {
  it('keeps the decimals it is given, padding to at least two', () => {
    expect(m('150.7').toJSON()).toBe('150.70');
    expect(m('150').toJSON()).toBe('150.00');
    expect(m('14.0462').toJSON()).toBe('14.0462');
    expect(m('-22.625').toJSON()).toBe('-22.625');
  });

  it('refuses numbers, floats in disguise and more than five decimals', () => {
    expect(() => m(1.5 as unknown as string)).toThrow(MoneyError);
    expect(() => m('1e3')).toThrow(MoneyError);
    expect(() => m('1,250')).toThrow(MoneyError);
    expect(() => m('0.123456')).toThrow(MoneyError);
    expect(() => m('')).toThrow(MoneyError);
    expect(() => m('NaN')).toThrow(MoneyError);
  });
});

describe('arithmetic', () => {
  it('divides by a whole quantity, rounding half away from zero to the stored precision', () => {
    expect(m('100').dividedBy(3n).toJSON()).toBe('33.33333');
    expect(m('100').dividedBy(3n, 2).toJSON()).toBe('33.33');
    expect(m('1').dividedBy(8n, 2).toJSON()).toBe('0.13');
    expect(m('-1').dividedBy(8n, 2).toJSON()).toBe('-0.13');
    // A weighted average cost: 4 packs at 10 and 6 packs at 12 cost 11.20 each.
    expect(m('10').times(4n).plus(m('12').times(6n)).dividedBy(10n).toJSON()).toBe('11.20');
    expect(() => m('1').dividedBy(0n)).toThrow(MoneyError);
  });

  it('adds and subtracts exactly, where floats would not', () => {
    expect(m('0.1').plus(m('0.2')).toJSON()).toBe('0.30');
    expect(m('1.10').minus(m('0.35')).toJSON()).toBe('0.75');
  });

  it('multiplies by a whole quantity only', () => {
    expect(m('12.50').times(3n).toJSON()).toBe('37.50');
    expect(m('0.00001').times(100000n).toJSON()).toBe('1.00');
  });

  it('takes a percent exactly, so VAT equals rate times net', () => {
    expect(m('100.33').percent(Percent.of('14')).toJSON()).toBe('14.0462');
    expect(m('452.50').percent(Percent.of('5.00')).toJSON()).toBe('22.625');
    expect(m('10').percent(Percent.zero()).toJSON()).toBe('0.00');
  });

  it('sums statement lines without re-rounding', () => {
    const lines = [m('22.63'), m('0.01'), m('99.99')];
    const total = lines.reduce((sum, line) => sum.plus(line), Money.zero());
    expect(total.toJSON()).toBe('122.63');
  });
});

describe('rounding', () => {
  it('rounds half away from zero to the piastre, like PostgreSQL round()', () => {
    expect(m('22.625').round().toJSON()).toBe('22.63');
    expect(m('-22.625').round().toJSON()).toBe('-22.63');
    expect(m('22.624').round().toJSON()).toBe('22.62');
    expect(m('22.635').round().toJSON()).toBe('22.64');
  });

  it('can round to another scale when a rule says so', () => {
    expect(m('14.0462').round(4).toJSON()).toBe('14.0462');
    expect(m('14.04625').round(4).toJSON()).toBe('14.0463');
    expect(m('149.5').round(0).toJSON()).toBe('150.00');
  });
});

describe('minor units', () => {
  it('converts whole piastres both ways', () => {
    expect(m('22.63').toMinorUnits()).toBe(2263n);
    expect(m('-0.01').toMinorUnits()).toBe(-1n);
    expect(Money.fromMinorUnits(2263n).toJSON()).toBe('22.63');
    expect(Money.fromMinorUnits(5n).toJSON()).toBe('0.05');
  });

  it('refuses to convert a fraction of a piastre', () => {
    expect(() => m('22.625').toMinorUnits()).toThrow(/round\(\)/);
  });
});

describe('comparison', () => {
  it('compares by value, not identity', () => {
    expect(m('1.50').eq(m('1.5'))).toBe(true);
    expect(m('1.50').lt(m('1.51'))).toBe(true);
    expect(m('1.50').gt(m('1.49'))).toBe(true);
    expect(m('1.50').gte(m('1.50'))).toBe(true);
    expect(m('1.50').lte(m('1.49'))).toBe(false);
    expect(Money.zero().isZero()).toBe(true);
    expect(m('-0.01').isNegative()).toBe(true);
  });

  it('sorts with compare()', () => {
    const sorted = [m('3'), m('1.5'), m('2')].sort(Money.compare).map((x) => x.toJSON());
    expect(sorted).toEqual(['1.50', '2.00', '3.00']);
  });
});

describe('safety', () => {
  it('refuses to act as a number', () => {
    const price = m('10');
    /* eslint-disable @typescript-eslint/restrict-plus-operands, @typescript-eslint/no-unsafe-return */
    // @ts-expect-error Money is not a number
    expect(() => price * 2).toThrow(MoneyError);
    // @ts-expect-error Money is not a number
    expect(() => price + 1).toThrow(MoneyError);
    /* eslint-enable */
  });

  it('serialises as a string in JSON, never a number', () => {
    expect(JSON.stringify({ total: m('452.5') })).toBe('{"total":"452.50"}');
    expect(`${m('7').toString()} EGP`).toBe('7.00 EGP');
  });
});

describe('Percent', () => {
  it('accepts 0 to 100 with two decimals and always prints two', () => {
    expect(Percent.of('5').toJSON()).toBe('5.00');
    expect(Percent.of('14.5').toJSON()).toBe('14.50');
    expect(Percent.of('100').toJSON()).toBe('100.00');
    expect(Percent.of('0').isZero()).toBe(true);
  });

  it('rejects negative, over 100, or three decimals', () => {
    expect(() => Percent.of('-1')).toThrow(MoneyError);
    expect(() => Percent.of('100.01')).toThrow(MoneyError);
    expect(() => Percent.of('5.125')).toThrow(MoneyError);
    expect(() => Percent.of(5 as unknown as string)).toThrow(MoneyError);
  });
});

describe('formatPrice', () => {
  it('formats Arabic with Western digits by default and English with the code first', () => {
    expect(formatPrice(m('1250.5'), 'ar')).toContain('1,250.50');
    expect(formatPrice(m('1250.5'), 'ar')).toContain('ج.م');
    expect(plain(formatPrice(m('1250.5'), 'en'))).toBe('EGP 1,250.50');
  });

  it('can show Arabic-Indic digits when asked', () => {
    expect(formatPrice(m('22.63'), 'ar', 'arab')).toContain('٢٢٫٦٣');
  });

  it('shows two decimals without touching the stored value', () => {
    const vat = m('14.0462');
    expect(plain(formatPrice(vat, 'en'))).toBe('EGP 14.05');
    expect(vat.toJSON()).toBe('14.0462');
  });
});
