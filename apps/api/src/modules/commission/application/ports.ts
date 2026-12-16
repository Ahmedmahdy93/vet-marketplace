import type { Percent } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type { Agreement, PromoPeriod } from '../domain/period.js';

export interface NewAgreement {
  readonly sellerId: string;
  readonly categoryId: string | null;
  readonly commissionPercent: Percent;
  readonly startsAt: Date;
  readonly reason: string | null;
  readonly createdBy: string | null;
}

export interface NewPromoPeriod {
  readonly sellerId: string;
  readonly commissionPercent: Percent;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly reason: string | null;
  readonly createdBy: string | null;
}

export interface AgreementsRepository {
  /** Every agreement of the seller, the latest start first. */
  listBySeller(sellerId: string): Promise<readonly Agreement[]>;
  /** The sellers' agreements that are open or end after `at`: in effect at `at`, or planned for later. */
  listCurrent(sellerIds: readonly string[], at: Date): Promise<readonly Agreement[]>;
  find(id: string): Promise<Agreement | undefined>;
  hasAny(sellerId: string): Promise<boolean>;
  /** 409 `commission.period_overlaps` when the database refuses the period. */
  insert(agreement: NewAgreement): Promise<Agreement>;
  /** Ends the period at `endsAt`; the database refuses to change one that is over (409 `commission.period_closed`). */
  end(id: string, endsAt: Date, updatedBy: string | null): Promise<Agreement>;
}

export interface PromoPeriodsRepository {
  listBySeller(sellerId: string): Promise<readonly PromoPeriod[]>;
  listCurrent(sellerIds: readonly string[], at: Date): Promise<readonly PromoPeriod[]>;
  find(id: string): Promise<PromoPeriod | undefined>;
  insert(period: NewPromoPeriod): Promise<PromoPeriod>;
  end(id: string, endsAt: Date, updatedBy: string | null): Promise<PromoPeriod>;
}

/** The database's transaction time: the one clock the history guard in the database compares against. */
export interface TransactionClock {
  now(): Promise<Date>;
}

/** Platform's typed settings, bound to `Settings`. */
export interface SettingsSource {
  current(): Promise<{
    readonly defaultCommissionPercent: Percent;
    readonly promoMonths: number;
  }>;
}

/** Catalog's categories, for the chain a product's category sits in. */
export interface CategoryTree {
  /** For each live category asked: itself, then its parent, up to the root. An unknown or deleted category is left out. */
  chainsOf(categoryIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>>;
}

/** Sellers' ownership check: 404 for a stranger, 403 for a member without the role. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string, role?: 'owner'): Promise<unknown>;
}

/** Sellers' directory: whether a seller exists. */
export interface SellerLookup {
  find(sellerId: string): Promise<{ readonly id: string } | undefined>;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const AGREEMENTS_REPOSITORY = Symbol('AgreementsRepository');
export const PROMO_PERIODS_REPOSITORY = Symbol('PromoPeriodsRepository');
export const TRANSACTION_CLOCK = Symbol('TransactionClock');
export const SETTINGS_SOURCE = Symbol('SettingsSource');
export const CATEGORY_TREE = Symbol('CategoryTree');
export const SELLER_ACCESS = Symbol('SellerAccess');
export const SELLER_LOOKUP = Symbol('SellerLookup');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
