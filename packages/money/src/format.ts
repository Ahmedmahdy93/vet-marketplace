import type { Money } from './money.js';

/**
 * The two display locales. The numbering system is always explicit so the
 * server and the browser print the same digits (see Multilingual data).
 * Western digits in Arabic are the current proposal, still open with Mahdy.
 */
export type PriceLocale = 'ar' | 'en';

export type DigitStyle = 'latn' | 'arab';

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(locale: PriceLocale, digits: DigitStyle): Intl.NumberFormat {
  const tag = locale === 'ar' ? `ar-EG-u-nu-${digits}` : `en-EG-u-nu-${digits}`;
  let instance = formatters.get(tag);
  if (!instance) {
    instance = new Intl.NumberFormat(tag, {
      style: 'currency',
      currency: 'EGP',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    formatters.set(tag, instance);
  }
  return instance;
}

/**
 * Formats a price for people: "1,250.50 ج.م." in Arabic, "EGP 1,250.50" in English.
 * Intl receives the exact decimal string, never a float. Amounts with more than
 * 2 decimals are shown rounded (half away from zero); the stored value is untouched.
 */
export function formatPrice(
  amount: Money,
  locale: PriceLocale,
  digits: DigitStyle = 'latn',
): string {
  // Intl accepts a decimal string and keeps its full precision (ES2023); no float is made.
  return formatter(locale, digits).format(amount.toJSON() as Intl.StringNumericLiteral);
}
