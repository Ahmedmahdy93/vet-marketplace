import type { FirstTouch } from '@vet/analytics-events';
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
import type { FlushResult, SearchCount, ViewBatch } from '../domain/browsing.js';
import type { CheckResult, StatementTotals, StoreTotals } from '../domain/reconciliation.js';
import type { ReportPeriod } from '../domain/report-period.js';
import type {
  PendingSinkEvent,
  SinkCapture,
  SinkDeletion,
  SinkDelivery,
  SkipReason,
} from '../domain/sink.js';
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
  /**
   * Inserts the statement and its adjustments and marks the lines it billed; false, changing
   * nothing, while a line it billed is not projected yet.
   */
  insertStatement(statement: IssuedStatement, sequenceNumber: number): Promise<boolean>;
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

/**
 * The store reports, read on the reporting connection (the read replica in production), so they
 * may lag the primary by a moment and never load it.
 */
export interface ReportsRepository {
  /** The days of the period with sales, from `analytics.seller_daily`. */
  salesByDay(sellerId: string, period: ReportPeriod): Promise<readonly DaySales[]>;
  /** The best-selling products by GMV, a merged duplicate's sales under its survivor. */
  topProducts(
    sellerId: string,
    period: ReportPeriod,
    limit: number,
  ): Promise<readonly ProductSales[]>;
  /** Views of each product's page in the period, a merged duplicate's under its survivor. */
  productViews(
    productIds: readonly string[],
    period: ReportPeriod,
  ): Promise<ReadonlyMap<string, number>>;
  /** The names the copies hold, every language of each product. */
  productNames(
    productIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, readonly { readonly languageCode: string; readonly name: string }[]>
  >;
}

/** The nightly check's record, on the primary. */
export interface CheckRunsRepository {
  recordRun(result: CheckResult): Promise<ReconciliationRun>;
  /** The latest run of each check. */
  latestRuns(): Promise<readonly ReconciliationRun[]>;
}

/** What Analytics has seen of a person: when their registration was projected, when erased. */
export interface UserRegistration {
  readonly registeredAt: Date | null;
  readonly erasedAt: Date | null;
}

/**
 * The browsing counters and first-touch attribution: product views, searches, where people and
 * organizations first came from, and the clean-up of the consumer's processed events.
 */
export interface BrowsingRepository {
  /**
   * Adds a sealed counter's views of products the read copy knows, once per flush id; undefined
   * when the flush was applied before (a retry after a crash).
   */
  applyViewFlush(batch: ViewBatch): Promise<FlushResult | undefined>;
  countSearch(search: SearchCount): Promise<void>;
  /** Keeps a person's first touch once; a second registration event changes nothing. */
  insertUserFirstTouch(userId: string, touch: FirstTouch, registeredAt: Date): Promise<void>;
  deleteUserFirstTouch(userId: string): Promise<void>;
  /**
   * The organization takes its owner's first touch, when the owner has one; once. True when it
   * took one now.
   */
  copyFirstTouchToOrganization(
    organizationId: string,
    ownerUserId: string,
    createdAt: Date,
  ): Promise<boolean>;
  /** Notes that the person's registration was projected; answers the person's record after it. */
  noteRegistered(userId: string, registeredAt: Date): Promise<UserRegistration>;
  /** Notes that the person was erased (the first erasure stays). */
  noteErased(userId: string, erasedAt: Date): Promise<void>;
  /** What Analytics has seen of the person: undefined before their registration or erasure. */
  registrationOf(userId: string): Promise<UserRegistration | undefined>;
  /** The organization waits for its owner's registration to be projected; once. */
  waitForOwner(organizationId: string, ownerUserId: string, createdAt: Date): Promise<void>;
  /**
   * The organizations waiting for the person's registration take the person's first touch, when
   * there is one, and stop waiting; answers how many took one.
   */
  settleWaitsOf(userId: string): Promise<number>;
  /** Takes the first touch out of the person's archived identity.UserRegistered (erasure). */
  stripFirstTouch(userId: string): Promise<void>;
  /** Deletes up to `limit` processed-event rows older than `cutoff`; answers how many. */
  deleteProcessedBefore(cutoff: Date, limit: number): Promise<number>;
  /** Deletes the record of flushes older than `cutoff`; answers how many. */
  deleteFlushesBefore(cutoff: Date): Promise<number>;
}

/** The PostHog server events waiting, sent or skipped. */
export interface SinkRepository {
  /**
   * Queues a server event once per domain event id; one for a person already erased is kept as
   * skipped (erased), so PostHog never hears of them again.
   */
  queueCapture(capture: SinkCapture): Promise<void>;
  /** True once Analytics has projected the person's erasure. */
  isErased(userId: string): Promise<boolean>;
  queueDeletion(deletion: SinkDeletion): Promise<void>;
  /** Skips every pending capture of the person; answers how many. */
  skipPendingOf(distinctId: string, reason: SkipReason): Promise<number>;
  /** Pending rows whose wait is over, oldest first. */
  due(limit: number): Promise<readonly PendingSinkEvent[]>;
  markSent(eventId: string): Promise<void>;
  markSkipped(eventId: string, reason: SkipReason): Promise<void>;
  /** Refused for good: kept with its error. */
  markFailed(eventId: string, error: string): Promise<void>;
  /** Counts a failed try, keeps the error and sets when to try again; answers the tries so far. */
  recordFailure(eventId: string, error: string, retry: RetryRule): Promise<number>;
  status(): Promise<SinkStatus>;
  /** Deletes up to `limit` rows finished before `cutoff`; answers how many. */
  deleteFinishedBefore(cutoff: Date, limit: number): Promise<number>;
}

export interface SinkStatus {
  readonly pending: number;
  /** Refused by PostHog in the last 30 days. */
  readonly failed: number;
  readonly oldestPendingAt: Date | null;
}

/**
 * Where server events go: PostHog in production (`ANALYTICS_SINK`), the log locally, nowhere
 * else. `deliver` throws `SinkRefusedError` when PostHog refuses the request itself.
 */
export interface AnalyticsSink {
  /** False when no sink is configured: rows are skipped, not sent. */
  readonly enabled: boolean;
  deliver(delivery: SinkDelivery): Promise<void>;
}

/** Whether the person's latest consent record grants analytics; bound to Identity's `Consents`. */
export interface ConsentCheck {
  isGranted(userId: string, purpose: 'analytics'): Promise<boolean>;
}

/**
 * The product-view counters in Redis: a hash per Cairo day, sealed under a flush id before it is
 * added to the database, so a flush that fails half way is retried without counting twice.
 */
export interface ViewCounter {
  increment(day: string, productId: string): Promise<void>;
  /** Seals the counters of these days that have views, each under a new flush id. */
  seal(days: readonly string[]): Promise<void>;
  /** Every sealed counter not released yet, the leftovers of a failed run included. */
  sealed(): Promise<readonly ViewBatch[]>;
  /** Forgets a sealed counter once the database has it. */
  release(batch: ViewBatch): Promise<void>;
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
export const BROWSING_REPOSITORY = Symbol('BrowsingRepository');
export const SINK_REPOSITORY = Symbol('SinkRepository');
export const ANALYTICS_SINK = Symbol('AnalyticsSink');
export const CONSENT_CHECK = Symbol('ConsentCheck');
export const VIEW_COUNTER = Symbol('ViewCounter');
export const FACTS_REPOSITORY = Symbol('FactsRepository');
export const REPORTS_REPOSITORY = Symbol('ReportsRepository');
export const CHECK_RUNS_REPOSITORY = Symbol('CheckRunsRepository');
export const ORDER_TOTALS_SOURCE = Symbol('OrderTotalsSource');
export const STATEMENT_TOTALS_SOURCE = Symbol('StatementTotalsSource');
export const SELLER_ACCESS = Symbol('SellerAccess');
export const SELLER_LOOKUP = Symbol('SellerLookup');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const PROJECTION_QUEUE = Symbol('ProjectionQueue');
export const FAILURE_REPORTER = Symbol('FailureReporter');
