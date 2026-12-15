import type { Money, Percent } from '@vet/money';
import { type CommissionRate, commissionOn, rateInEffect } from '../domain/period.js';
import type {
  AgreementsRepository,
  CategoryTree,
  PromoPeriodsRepository,
  SettingsSource,
} from './ports.js';

/**
 * The percent the platform keeps of a sale, a public interface of the module (architecture doc,
 * "Commission history"): Orders asks it for every line at checkout and stores the percent, its
 * source and the rounded amount, so statements explain every line and a later change never
 * touches an order. Bind a port with `useExisting: CommissionRates`.
 */
export class CommissionRates {
  constructor(
    private readonly agreements: AgreementsRepository,
    private readonly promos: PromoPeriodsRepository,
    private readonly categories: CategoryTree,
    private readonly settings: SettingsSource,
  ) {}

  /** The rate for a product of `categoryId` (null for none) sold by the seller at `at`. */
  async rateFor(
    sellerId: string,
    categoryId: string | null,
    at: Date = new Date(),
  ): Promise<CommissionRate> {
    const rates = await this.ratesFor(sellerId, [categoryId], at);
    const rate = rates.get(categoryId);
    if (rate === undefined) throw new Error('ratesFor answered without the category asked');
    return rate;
  }

  /** One rate per distinct category of one seller: what an order with several lines asks for at once. */
  async ratesFor(
    sellerId: string,
    categoryIds: readonly (string | null)[],
    at: Date = new Date(),
  ): Promise<ReadonlyMap<string | null, CommissionRate>> {
    const distinct = [...new Set(categoryIds)];
    const known = distinct.filter((categoryId): categoryId is string => categoryId !== null);
    const [promos, agreements, settings, chains] = await Promise.all([
      this.promos.listCurrent([sellerId], at),
      this.agreements.listCurrent([sellerId], at),
      this.settings.current(),
      known.length === 0 ? new Map<string, readonly string[]>() : this.categories.chainsOf(known),
    ]);
    const rates = new Map<string | null, CommissionRate>();
    for (const categoryId of distinct) {
      const categoryChain = categoryId === null ? [] : (chains.get(categoryId) ?? []);
      rates.set(
        categoryId,
        rateInEffect({
          promos,
          agreements,
          categoryChain,
          at,
          fallback: settings.defaultCommissionPercent,
        }),
      );
    }
    return rates;
  }

  /** The commission on a line total at `percent`, rounded to the piastre. */
  commissionOn(lineTotal: Money, percent: Percent): Money {
    return commissionOn(lineTotal, percent);
  }
}
