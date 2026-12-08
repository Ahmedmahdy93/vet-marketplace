import { Big, type BigValue } from './big.js';
import type { DecimalString } from './decimal-string.js';
import { MoneyError } from './money.js';

/** "5", "5.0", "14.00", "100": 0 to 100 with at most 2 decimals. Request schemas use it too. */
export const PERCENT_PATTERN = /^(?:100(?:\.00?)?|\d{1,2}(?:\.\d{1,2})?)$/;

/**
 * A rate such as commission, VAT or discount, from 0 to 100 with at most 2 decimals.
 * "5.00" means 5%; only `Money.percent()` divides by 100.
 */
export class Percent {
  private readonly value: BigValue;

  private constructor(value: BigValue) {
    this.value = value;
  }

  /** Parses "5", "5.0" or "14.00". Throws outside 0 to 100 or with more than 2 decimals. */
  static of(rate: string): Percent {
    if (typeof rate !== 'string' || !PERCENT_PATTERN.test(rate)) {
      throw new MoneyError(
        `Not a percent string (0 to 100, at most 2 decimals): ${JSON.stringify(rate)}`,
      );
    }
    return new Percent(Big(rate));
  }

  static zero(): Percent {
    return new Percent(Big('0'));
  }

  eq(other: Percent): boolean {
    return this.value.eq(other.value);
  }

  isZero(): boolean {
    return this.value.eq(Big('0'));
  }

  /** Always 2 decimals: "5.00", "14.00". */
  toJSON(): DecimalString {
    return this.value.toFixed(2) as DecimalString;
  }

  toString(): string {
    return this.toJSON();
  }

  valueOf(): never {
    throw new MoneyError('Percent cannot be used as a number');
  }
}
