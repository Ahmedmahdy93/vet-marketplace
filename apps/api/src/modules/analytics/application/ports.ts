import type { Principal } from '../../../shared/auth/principal.js';
import type { DomainEvent } from '../../../shared/events/index.js';
import type {
  ArchivedEvent,
  CategoryCopy,
  ClaimFacts,
  ClaimStepKind,
  IssuedStatement,
  OrderStep,
  PlacedOrder,
  ProductCopy,
  SellerCopy,
  StatementChange,
} from '../domain/event-facts.js';
import type { CheckResult, StatementTotals, StoreTotals } from '../domain/reconciliation.js';
import type { ReportPeriod } from '../domain/report-period.js';
import type { DaySales, ProductSales } from '../domain/store-report.js';

/** How a failed try waits for the next one. */
export interface RetryRule {
  readonly baseSeconds: number;
  readonly capSeconds: number;
}

/** An event that used every try, as staff see it. */
export interface FailedEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly occurredAt: Date;
  readonly attempts: number;
  readonly lastError: string | null;
}

export interface ArchiveStatus {
  /** Not projected yet, with tries left. */
  readonly waiting: number;
  /** Not projected after every try: they wait for a replay. */
  readonly failed: number;
  /** When the oldest event not projected yet happened; null when every event is projected. */
  readonly oldestWaitingAt: Date | null;
  /** The newest of the failed events, at most 20. */
  readonly failures: readonly FailedEvent[];
}

/** `analytics.domain_events`: the inbox and archive. */
export interface ArchiveRepository {
  /** Stores the event once; false when its id is there already. */
  store(event: DomainEvent): Promise<boolean>;
  /** Events to project now, oldest first: not projected, tries left and their wait over. */
  due(limit: number, maxAttempts: number): Promise<readonly string[]>;
  /** The event locked for its projection; undefined when projected meanwhile or locked by another projector. */
  lockWaiting(eventId: string): Promise<ArchivedEvent | undefined>;
  markProjected(eventId: string): Promise<void>;
  /** Counts a failed try, keeps the error and sets when to try again; answers the tries so far. */
  recordFailure(eventId: string, error: string, retry: RetryRule): Promise<number>;
  /** Gives the events that used every try a fresh set; answers how many. */
  resetFailed(maxAttempts: number): Promise<number>;
  status(maxAttempts: number): Promise<ArchiveStatus>;
  /** Deletes up to `limit` projected events that happened before `cutoff`; answers how many. */
  deleteProjectedBefore(cutoff: Date, limit: number): Promise<number>;
}

/** The facts and read copies the projections write, and what the nightly check reads back. */
export interface FactsRepository {
  /** Inserts the order and its lines; false when the order was there already. */
  insertOrder(order: PlacedOrder, sequenceNumber: number): Promise<boolean>;
  /** Fills the step's time once and moves the status by the sequence rule; false for an order not projected yet. */
  applyOrderStep(step: OrderStep, sequenceNumber: number): Promise<boolean>;
  insertClaim(claim: ClaimFacts, openedAt: Date, sequenceNumber: number): Promise<void>;
  /** False for a claim not projected yet. */
  applyClaimStep(
    step: ClaimStepKind,
    claim: ClaimFacts,
    at: Date,
    sequenceNumber: number,
  ): Promise<boolean>;
  /** Inserts the statement and its adjustments and marks the lines it billed. */
  insertStatement(statement: IssuedStatement, sequenceNumber: number): Promise<void>;
  /** False for a statement not projected yet. */
  applyStatementChange(change: StatementChange, sequenceNumber: number): Promise<boolean>;
  upsertSeller(seller: SellerCopy, sequenceNumber: number): Promise<void>;
  upsertProduct(product: ProductCopy, sequenceNumber: number): Promise<void>;
  upsertCategory(category: CategoryCopy, sequenceNumber: number): Promise<void>;
  /** Per store, the facts of the orders placed on the Cairo day `day`. */
  placedOn(day: string): Promise<readonly StoreTotals[]>;
  /** Per store, the facts of the orders closed on the Cairo day `day`. */
  closedOn(day: string): Promise<readonly StoreTotals[]>;
  /** The statements of the month (`yyyy-mm`) with the lines and adjustments the facts put on them. */
  statementsOf(month: string): Promise<readonly StatementTotals[]>;
}

export interface ReconciliationRun extends CheckResult {
  readonly runId: string;
  readonly ranAt: Date;
}

/** The store reports and the nightly check's record. */
export interface ReportsRepository {
  /** The days of the period with sales, from `analytics.seller_daily`. */
  salesByDay(sellerId: string, period: ReportPeriod): Promise<readonly DaySales[]>;
  /** The best-selling products by GMV, a merged duplicate's sales under its survivor. */
  topProducts(
    sellerId: string,
    period: ReportPeriod,
    limit: number,
  ): Promise<readonly ProductSales[]>;
  /** The names the copies hold, every language of each product. */
  productNames(
    productIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, readonly { readonly languageCode: string; readonly name: string }[]>
  >;
  recordRun(result: CheckResult): Promise<ReconciliationRun>;
  /** The latest run of each check. */
  latestRuns(): Promise<readonly ReconciliationRun[]>;
}

/** Orders' totals per store for a Cairo day; bound to Orders' `OrderStatistics`. */
export interface OrderTotalsSource {
  placedOn(day: string): Promise<readonly StoreTotals[]>;
  closedOn(day: string): Promise<readonly StoreTotals[]>;
}

/** Commission's issued statements of a month; bound to Commission's `IssuedStatements`. */
export interface StatementTotalsSource {
  totalsForMonth(month: string): Promise<readonly StatementTotals[]>;
}

/** Who may read a store's reports: its team; bound to Sellers' `SellerAccess` (404 for anyone else). */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string): Promise<unknown>;
}

/** Whether a store exists, for staff reading its reports; bound to Sellers' `SellerDirectory`. */
export interface SellerLookup {
  find(sellerId: string): Promise<{ readonly id: string } | undefined>;
}

/** The languages to try, in order, when naming a product; bound to Platform's `Languages`. */
export interface LanguageOrder {
  order(requested: string): Promise<readonly string[]>;
}

/** Starts a projector run now, besides the one every minute. */
export interface ProjectionQueue {
  enqueue(): Promise<void>;
}

/** Where failures someone must look at go; bound to the shared `ERROR_REPORTER`. */
export interface FailureReporter {
  report(error: unknown, context?: { readonly kind?: string }): void;
}

export const ARCHIVE_REPOSITORY = Symbol('ArchiveRepository');
export const FACTS_REPOSITORY = Symbol('FactsRepository');
export const REPORTS_REPOSITORY = Symbol('ReportsRepository');
export const ORDER_TOTALS_SOURCE = Symbol('OrderTotalsSource');
export const STATEMENT_TOTALS_SOURCE = Symbol('StatementTotalsSource');
export const SELLER_ACCESS = Symbol('SellerAccess');
export const SELLER_LOOKUP = Symbol('SellerLookup');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const PROJECTION_QUEUE = Symbol('ProjectionQueue');
export const FAILURE_REPORTER = Symbol('FailureReporter');
