import { DomainError } from '@vet/contracts';
import type { Percent } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  cairoDate,
  isTaxCategory,
  openPeriod,
  rateOn,
  TAX_CATEGORIES,
  type TaxCategory,
  type TaxRate,
} from '../domain/tax-rate.js';
import type { EventPublisher, TaxRatesRepository } from './ports.js';

export interface NewRateInput {
  readonly taxCategory: TaxCategory;
  readonly vatPercent: Percent;
  /** `yyyy-mm-dd`, the first day the rate applies; may be in the future. */
  readonly startsAt: string;
}

/**
 * VAT rates per tax category, a public interface of the module (see "VAT" in the architecture
 * doc). Catalog checks a product's tax category with `isKnown`; Checkout will copy `percentOn`
 * for the order's day onto every line. Admins add a rate from a date, which ends the current
 * period of that category; every addition is an audit entry.
 */
export class TaxRates {
  constructor(
    private readonly rates: TaxRatesRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  categories(): readonly TaxCategory[] {
    return TAX_CATEGORIES;
  }

  isKnown(code: string): code is TaxCategory {
    return isTaxCategory(code);
  }

  list(): Promise<readonly TaxRate[]> {
    return this.rates.list();
  }

  /** The percent of `category` on `date` (today in Cairo by default); undefined before the first period. */
  async percentOn(category: TaxCategory, date: string = cairoDate()): Promise<Percent | undefined> {
    return rateOn(await this.rates.list(), category, date)?.vatPercent;
  }

  /**
   * Adds a period. The category's open period ends the day the new one starts, so the new start
   * must come after it began (422 `platform.tax_rate_not_later`).
   */
  async add(input: NewRateInput, actorUserId: string): Promise<TaxRate> {
    return this.uow.run(async () => {
      const current = openPeriod(await this.rates.list(), input.taxCategory);
      if (current !== undefined && input.startsAt <= current.startsAt) {
        throw new DomainError('platform.tax_rate_not_later', { startsAt: current.startsAt });
      }
      if (current !== undefined) await this.rates.endPeriod(current.id, input.startsAt);
      const added = await this.rates.insert({ ...input, createdBy: actorUserId });
      await this.events.publish(
        auditEvent({
          module: 'platform',
          aggregateId: added.id,
          sequenceNumber: 1,
          record: {
            action: 'tax_rate.added',
            entityType: 'platform.tax_rate',
            entityId: added.id,
            changedFields: ['taxCategory', 'vatPercent', 'startsAt'],
            before:
              current === undefined
                ? null
                : {
                    taxCategory: current.taxCategory,
                    vatPercent: current.vatPercent.toJSON(),
                    startsAt: current.startsAt,
                  },
            after: {
              taxCategory: added.taxCategory,
              vatPercent: added.vatPercent.toJSON(),
              startsAt: added.startsAt,
            },
          },
        }),
      );
      return added;
    });
  }
}
