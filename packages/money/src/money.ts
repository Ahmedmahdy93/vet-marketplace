import { Big, type BigValue } from './big.js';
import { type DecimalString, isDecimalString } from './decimal-string.js';
import type { Percent } from './percent.js';

/** Most decimals a stored amount may carry: PostgreSQL numeric(20,5) and Egypt's e-invoice. */
export const MAX_SCALE = 5;
/** Decimals of a piastre: every total due, payment and statement amount is whole piastres. */
export const PIASTRE_SCALE = 2;

export class MoneyError extends Error {
  override readonly name = 'MoneyError';
}

// big.js strict mode refuses number arguments everywhere, so constants are strings too.
const ZERO = Big('0');
const HUNDRED = Big('100');

const INPUT_PATTERN = /^-?\d{1,15}(\.\d{1,5})?$/;

/**
 * An exact amount in Egyptian pounds, the only currency.
 *
 * - Built only from decimal strings; JavaScript numbers are refused at compile time and at run time.
 * - Keeps every decimal it is given (at most 5). Nothing rounds except `round()`.
 * - Arithmetic never throws for ordinary use; `valueOf()` throws so `money * 2` fails loudly.
 */
export class Money {
  private readonly value: BigValue;

  private constructor(value: BigValue) {
    if (value.c.length - value.e - 1 > MAX_SCALE) {
      throw new MoneyError(
        `Money keeps at most ${String(MAX_SCALE)} decimals, got ${value.toString()}`,
      );
    }
    this.value = value;
  }

  /** Parses "150.75" style input. Throws on numbers, floats in strings, or more than 5 decimals. */
  static of(this: void, amount: string): Money {
    if (typeof amount !== 'string' || !INPUT_PATTERN.test(amount)) {
      throw new MoneyError(`Not a decimal amount string: ${JSON.stringify(amount)}`);
    }
    return new Money(Big(amount));
  }

  static zero(): Money {
    return new Money(Big('0'));
  }

  /** From whole piastres (for example 2263n), the shape payment gateways use. */
  static fromMinorUnits(piastres: bigint): Money {
    return new Money(Big(piastres.toString()).div(HUNDRED));
  }

  plus(other: Money): Money {
    return new Money(this.value.plus(other.value));
  }

  minus(other: Money): Money {
    return new Money(this.value.minus(other.value));
  }

  /** Multiplies by a whole quantity, such as packs ordered. */
  times(quantity: bigint): Money {
    return new Money(this.value.times(Big(quantity.toString())));
  }

  /** The given percent of this amount, exact: 14% of 100.33 is 14.0462. Round it yourself where the rules say. */
  percent(rate: Percent): Money {
    return new Money(this.value.times(Big(rate.toJSON())).div(HUNDRED));
  }

  negated(): Money {
    return new Money(this.value.neg());
  }

  /**
   * Divides by a whole quantity, such as the packs on a shelf, rounding half away from zero to
   * `scale` decimals (the stored precision by default, at most 5): the one quotient the codebase
   * takes, for a weighted average cost. Throws on zero.
   */
  dividedBy(quantity: bigint, scale: number = MAX_SCALE): Money {
    if (quantity === 0n) throw new MoneyError('Money cannot be divided by zero');
    return new Money(this.value.div(Big(quantity.toString())).round(scale, 1));
  }

  /** The only rounding in the codebase: half away from zero, to whole piastres by default. */
  round(scale: number = PIASTRE_SCALE): Money {
    return new Money(this.value.round(scale, 1));
  }

  /** Whole piastres for a payment gateway. Throws if the amount is not already whole piastres. */
  toMinorUnits(): bigint {
    if (!this.value.eq(this.value.round(PIASTRE_SCALE, 1))) {
      throw new MoneyError(`${this.toJSON()} is not whole piastres; round() it first`);
    }
    return BigInt(this.value.times(HUNDRED).toFixed(0));
  }

  eq(other: Money): boolean {
    return this.value.eq(other.value);
  }

  lt(other: Money): boolean {
    return this.value.lt(other.value);
  }

  gt(other: Money): boolean {
    return this.value.gt(other.value);
  }

  lte(other: Money): boolean {
    return !this.gt(other);
  }

  gte(other: Money): boolean {
    return !this.lt(other);
  }

  isZero(): boolean {
    return this.value.eq(ZERO);
  }

  isNegative(): boolean {
    return this.value.lt(ZERO);
  }

  /** Sorts ascending. */
  static compare(this: void, a: Money, b: Money): -1 | 0 | 1 {
    return a.value.cmp(b.value);
  }

  /**
   * The JSON and database form: at least 2 decimals, up to 5, never rounded.
   * "150.7" becomes "150.70"; "14.0462" stays "14.0462".
   */
  toJSON(): DecimalString {
    const scale = Math.max(PIASTRE_SCALE, this.value.c.length - this.value.e - 1);
    const text = this.value.toFixed(scale);
    if (!isDecimalString(text)) {
      throw new MoneyError(`Amount out of range: ${text}`);
    }
    return text;
  }

  toString(): string {
    return this.toJSON();
  }

  /** Money is not a number: `money * 2` or `money + 1` must fail, not silently coerce. */
  valueOf(): never {
    throw new MoneyError('Money cannot be used as a number; use plus(), times() and compare()');
  }
}
