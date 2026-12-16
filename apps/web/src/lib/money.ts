import { formatPrice, Money, type PriceLocale } from '@vet/money';

/**
 * A Money string from the API as people read it: "EGP 150.00" in English, "150.00 ج.م." in
 * Arabic, Western digits in both. The string reaches Intl as an exact decimal, never a float.
 */
export function price(amount: string, locale: PriceLocale): string {
  return formatPrice(Money.of(amount), locale);
}

/** Whether an amount is nothing, such as a delivery fee of 0.00. */
export const isZeroAmount = (amount: string): boolean => Money.of(amount).eq(Money.zero());

const percentFormats = new Map<PriceLocale, Intl.NumberFormat>();

/**
 * A Percent string from the API as people read it: "5%" or "7.5%", Western digits in both
 * languages. The string reaches Intl as an exact decimal and is shown as it is, not times 100.
 */
export function percent(rate: string, locale: PriceLocale): string {
  let format = percentFormats.get(locale);
  if (format === undefined) {
    format = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG-u-nu-latn', {
      style: 'unit',
      unit: 'percent',
      maximumFractionDigits: 2,
    });
    percentFormats.set(locale, format);
  }
  return format.format(rate as Intl.StringNumericLiteral);
}
