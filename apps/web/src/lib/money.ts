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
