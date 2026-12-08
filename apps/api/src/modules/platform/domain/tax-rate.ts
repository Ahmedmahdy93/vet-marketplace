import type { Percent } from '@vet/money';

/**
 * The tax categories (see "VAT" in the architecture doc): Catalog gives each product one, and
 * Platform holds the dated VAT percent of each. Standard is Egypt's 14%; exempt covers vaccines,
 * serums, drugs and most fodder; reduced is the 5% some equipment pays. The list is the accountant's
 * to confirm; a new category is a line here and a CHECK change in both modules.
 */
export const TAX_CATEGORIES = ['standard', 'exempt', 'reduced'] as const;

export type TaxCategory = (typeof TAX_CATEGORIES)[number];

export function isTaxCategory(value: string): value is TaxCategory {
  return (TAX_CATEGORIES as readonly string[]).includes(value);
}

/** `yyyy-mm-dd`, as PostgreSQL's date prints it; compared as text. */
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface TaxRate {
  readonly id: string;
  readonly taxCategory: TaxCategory;
  readonly vatPercent: Percent;
  /** The first day the rate applies. */
  readonly startsAt: string;
  /** The first day it no longer applies; null for the current period. */
  readonly endsAt: string | null;
  readonly createdAt: Date;
  /** The admin who added it; null for the launch rates. */
  readonly createdBy: string | null;
}

/** The rate of `category` on `date`, if any period covers it. */
export function rateOn(
  rates: readonly TaxRate[],
  category: TaxCategory,
  date: string,
): TaxRate | undefined {
  return rates.find(
    (rate) =>
      rate.taxCategory === category &&
      rate.startsAt <= date &&
      (rate.endsAt === null || date < rate.endsAt),
  );
}

/** The period of `category` that has no end yet. */
export function openPeriod(rates: readonly TaxRate[], category: TaxCategory): TaxRate | undefined {
  return rates.find((rate) => rate.taxCategory === category && rate.endsAt === null);
}

/** Today in Cairo as `yyyy-mm-dd`: the platform's one time zone decides which rate a day gets. */
export function cairoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
