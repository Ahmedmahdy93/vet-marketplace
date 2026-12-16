import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { ReportingDatabase } from '../../shared/database/reporting-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { JOBS_CONFIG, type JobsConfig } from '../../shared/jobs/config.js';
import { ERROR_REPORTER } from '../../shared/sentry/error-reporter.js';
import { CommissionModule, IssuedStatements } from '../commission/index.js';
import { Consents, IdentityModule } from '../identity/index.js';
import { OrdersModule, OrderStatistics } from '../orders/index.js';
import { Languages, PlatformModule } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminAnalyticsController } from './api/admin-analytics.controller.js';
import { AdminReportsController } from './api/admin-reports.controller.js';
import { ProductViewsController } from './api/product-views.controller.js';
import { ReportScope } from './api/report-scope.js';
import { SellerReportsController } from './api/seller-reports.controller.js';
import { ArchiveRetention } from './application/archive-retention.js';
import { EventInbox } from './application/event-inbox.js';
import { NightlyCheck } from './application/nightly-check.js';
import {
  ANALYTICS_SINK,
  type AnalyticsSink,
  ARCHIVE_REPOSITORY,
  type ArchiveRepository,
  BROWSING_REPOSITORY,
  type BrowsingRepository,
  CHECK_RUNS_REPOSITORY,
  type CheckRunsRepository,
  CONSENT_CHECK,
  type ConsentCheck,
  FACTS_REPOSITORY,
  type FactsRepository,
  FAILURE_REPORTER,
  type FailureReporter,
  LANGUAGE_ORDER,
  type LanguageOrder,
  ORDER_TOTALS_SOURCE,
  type OrderTotalsSource,
  PROJECTION_QUEUE,
  REPORTS_REPOSITORY,
  type ReportsRepository,
  SELLER_ACCESS,
  SELLER_LOOKUP,
  SINK_REPOSITORY,
  type SinkRepository,
  STATEMENT_TOTALS_SOURCE,
  type StatementTotalsSource,
  VIEW_COUNTER,
  type ViewCounter,
} from './application/ports.js';
import { ProductViews, ViewFlush } from './application/product-views.js';
import { Projections } from './application/projections.js';
import { Projector } from './application/projector.js';
import { SinkRelay } from './application/sink-relay.js';
import { StoreReports } from './application/store-reports.js';
import { AnalyticsJobs } from './infrastructure/analytics-jobs.js';
import {
  KyselyArchiveRepository,
  KyselyCheckRunsRepository,
  KyselyFactsRepository,
  KyselyReportsRepository,
} from './infrastructure/analytics.repositories.js';
import {
  KyselyBrowsingRepository,
  KyselySinkRepository,
} from './infrastructure/browsing.repositories.js';
import type { DB } from './infrastructure/database.types.js';
import { OnAnyEvent } from './infrastructure/on-any-event.js';
import { analyticsSinkFromEnv } from './infrastructure/posthog-sink.js';
import { RedisViewCounter } from './infrastructure/redis-view-counter.js';

/**
 * Analytics module. Owns the `analytics` database schema; no other module may read its tables.
 * Owns: the event inbox and archive (`domain_events`, every event but the transient ones, kept 25
 * months), the order, line, claim and statement facts projected from it, read copies of store,
 * product and category names, the product-view and search-term counters, first-touch attribution,
 * PostHog's server events (`sink_events`), the metric views Metabase and the store reports read
 * (the `metabase` database role reads those views and nothing else; the store reports read them on
 * the replica in production), and the nightly check's record. Publishes: none. Consumes: every
 * event (`@Subscribes` to `*`; searches are counted, not archived). Asks Orders
 * (`OrderStatistics`) and Commission (`IssuedStatements`) for the totals the nightly check
 * compares, Sellers who may read a store's reports (`SellerAccess`) and whether a store exists
 * (`SellerDirectory`), Platform the order of languages to name products in (`Languages`) and
 * Identity whether a person accepted analytics (`Consents`). Serves the anonymous `POST /v1/product-views`, counted in Redis. Runs the worker
 * jobs `analytics.project` and `analytics.sink` (every minute), `analytics.views_flush` (every
 * five minutes), `analytics.reconcile` (04:25 Cairo) and `analytics.retention` (04:50 Cairo).
 */
@Module({
  imports: [
    DatabaseModule.forModule('analytics'),
    // The store reports read the views on the replica in production.
    DatabaseModule.forReports('analytics'),
    OrdersModule,
    CommissionModule,
    SellersModule,
    PlatformModule,
    IdentityModule,
  ],
  controllers: [
    SellerReportsController,
    AdminReportsController,
    AdminAnalyticsController,
    ProductViewsController,
  ],
  providers: [
    {
      provide: ARCHIVE_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyArchiveRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: FACTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyFactsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: REPORTS_REPOSITORY,
      useFactory: (db: ReportingDatabase<DB>) => new KyselyReportsRepository(db),
      inject: [ReportingDatabase],
    },
    {
      provide: CHECK_RUNS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyCheckRunsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: BROWSING_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyBrowsingRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: SINK_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySinkRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: ANALYTICS_SINK, useFactory: () => analyticsSinkFromEnv() },
    {
      provide: VIEW_COUNTER,
      useFactory: (jobs: JobsConfig) => new RedisViewCounter(jobs.redis, jobs.prefix),
      inject: [JOBS_CONFIG],
    },
    { provide: CONSENT_CHECK, useExisting: Consents },
    { provide: ORDER_TOTALS_SOURCE, useExisting: OrderStatistics },
    { provide: STATEMENT_TOTALS_SOURCE, useExisting: IssuedStatements },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: SELLER_LOOKUP, useExisting: SellerDirectory },
    { provide: LANGUAGE_ORDER, useExisting: Languages },
    { provide: FAILURE_REPORTER, useExisting: ERROR_REPORTER },
    AnalyticsJobs,
    { provide: PROJECTION_QUEUE, useExisting: AnalyticsJobs },
    {
      provide: EventInbox,
      useFactory: (archive: ArchiveRepository, browsing: BrowsingRepository) =>
        new EventInbox(archive, browsing),
      inject: [ARCHIVE_REPOSITORY, BROWSING_REPOSITORY],
    },
    {
      provide: Projections,
      useFactory: (facts: FactsRepository, browsing: BrowsingRepository, sink: SinkRepository) =>
        new Projections(facts, browsing, sink),
      inject: [FACTS_REPOSITORY, BROWSING_REPOSITORY, SINK_REPOSITORY],
    },
    {
      provide: SinkRelay,
      useFactory: (
        rows: SinkRepository,
        sink: AnalyticsSink,
        consent: ConsentCheck,
        uow: UnitOfWork,
        reporter: FailureReporter,
      ) => new SinkRelay(rows, sink, consent, uow, reporter),
      inject: [SINK_REPOSITORY, ANALYTICS_SINK, CONSENT_CHECK, UNIT_OF_WORK, FAILURE_REPORTER],
    },
    {
      provide: ProductViews,
      useFactory: (counter: ViewCounter) => new ProductViews(counter),
      inject: [VIEW_COUNTER],
    },
    {
      provide: ViewFlush,
      useFactory: (counter: ViewCounter, browsing: BrowsingRepository, uow: UnitOfWork) =>
        new ViewFlush(counter, browsing, uow),
      inject: [VIEW_COUNTER, BROWSING_REPOSITORY, UNIT_OF_WORK],
    },
    {
      provide: Projector,
      useFactory: (
        archive: ArchiveRepository,
        projections: Projections,
        uow: UnitOfWork,
        reporter: FailureReporter,
      ) => new Projector(archive, projections, uow, reporter),
      inject: [ARCHIVE_REPOSITORY, Projections, UNIT_OF_WORK, FAILURE_REPORTER],
    },
    {
      provide: NightlyCheck,
      useFactory: (
        facts: FactsRepository,
        runs: CheckRunsRepository,
        orders: OrderTotalsSource,
        statements: StatementTotalsSource,
        uow: UnitOfWork,
        reporter: FailureReporter,
      ) => new NightlyCheck(facts, runs, orders, statements, uow, reporter),
      inject: [
        FACTS_REPOSITORY,
        CHECK_RUNS_REPOSITORY,
        ORDER_TOTALS_SOURCE,
        STATEMENT_TOTALS_SOURCE,
        UNIT_OF_WORK,
        FAILURE_REPORTER,
      ],
    },
    {
      provide: ArchiveRetention,
      useFactory: (
        archive: ArchiveRepository,
        browsing: BrowsingRepository,
        sink: SinkRepository,
        uow: UnitOfWork,
      ) => new ArchiveRetention(archive, browsing, sink, uow),
      inject: [ARCHIVE_REPOSITORY, BROWSING_REPOSITORY, SINK_REPOSITORY, UNIT_OF_WORK],
    },
    {
      provide: StoreReports,
      useFactory: (reports: ReportsRepository, languages: LanguageOrder) =>
        new StoreReports(reports, languages),
      inject: [REPORTS_REPOSITORY, LANGUAGE_ORDER],
    },
    OnAnyEvent,
    ReportScope,
  ],
})
export class AnalyticsModule {}
