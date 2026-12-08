/**
 * A decimal amount as the API, the database and the outbox carry it: a string
 * such as "150.75" or "14.0462". Only `Money.toJSON()` and `Percent.toJSON()`
 * create one. The brand stops ordinary strings from being passed where a
 * checked amount is expected.
 */
export type DecimalString = string & { readonly __brand: 'DecimalString' };

/** The exact shape the API accepts and emits: at most 15 integer and 5 decimal digits. */
export const DECIMAL_STRING_PATTERN = /^-?[0-9]{1,15}(\.[0-9]{1,5})?$/;

export function isDecimalString(value: string): value is DecimalString {
  return DECIMAL_STRING_PATTERN.test(value);
}
