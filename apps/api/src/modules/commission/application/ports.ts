import type { Percent } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type { TaxCategory } from '../../platform/index.js';
import type { Agreement, PromoPeriod } from '../domain/period.js';
import type {
  Statement,
  StatementDraft,
  StatementLine,
  StatementStatus,
} from '../domain/statement.js';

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
    readonly settlementDueDays: number;
  }>;
}

/** Platform's dated VAT rates, bound to `TaxRates`: the percent of a tax category on a Cairo day. */
export interface VatRateSource {
  percentOn(category: TaxCategory, day: string): Promise<Percent | undefined>;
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

/** Sellers' directory: whether a seller exists, its store name and whether it is the platform's own store. */
export interface SellerLookup {
  find(sellerId: string): Promise<
    | {
        readonly id: string;
        readonly name: string;
        readonly isPlatform: boolean;
      }
    | undefined
  >;
}

/** A closed order's line as `orders.OrderClosed` carries it. */
export type NewStatementLine = Omit<StatementLine, 'statementId'>;

export interface StatementFilter {
  readonly sellerId?: string | undefined;
  /** `yyyy-mm`. */
  readonly month?: string | undefined;
  readonly status?: StatementStatus | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/** Statements and their lines: lines are inserted once and join one statement once; statements are inserted once. */
export interface StatementsRepository {
  /** Inserts the lines a statement has not seen yet; a line already recorded stays as it is. Answers how many were new. */
  recordLines(lines: readonly NewStatementLine[]): Promise<number>;
  /** The sellers with lines on no statement that closed before `month` ended in Cairo. */
  sellersToBill(month: string): Promise<readonly string[]>;
  /** The seller's lines on no statement that closed before `month` ended in Cairo, locked for the statement; oldest closing first. */
  unbilledLines(sellerId: string, month: string): Promise<readonly StatementLine[]>;
  findForMonth(sellerId: string, month: string): Promise<Statement | undefined>;
  /** Inserts the statement; undefined when the seller has one for that month already. */
  insert(draft: StatementDraft): Promise<Statement | undefined>;
  /** Puts the lines on the statement; answers how many moved. */
  attachLines(statementId: string, orderLineIds: readonly string[]): Promise<number>;
  find(statementId: string): Promise<Statement | undefined>;
  /** The statement's lines, oldest closing first. */
  linesOf(statementId: string): Promise<readonly StatementLine[]>;
  /** Newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: StatementFilter): Promise<readonly Statement[]>;
}

/** The worker's queue of statements to issue, one job per seller and month at a time. */
export interface StatementQueue {
  enqueue(job: { readonly sellerId: string; readonly month: string }): Promise<void>;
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
export const VAT_RATE_SOURCE = Symbol('VatRateSource');
export const STATEMENTS_REPOSITORY = Symbol('StatementsRepository');
export const STATEMENT_QUEUE = Symbol('StatementQueue');
