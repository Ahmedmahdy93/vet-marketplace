import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { ERROR_REPORTER } from '../../shared/sentry/error-reporter.js';
import { CommissionModule, IssuedStatements } from '../commission/index.js';
import { OrdersModule, OrderStatistics } from '../orders/index.js';
import { Languages, PlatformModule } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminAnalyticsController } from './api/admin-analytics.controller.js';
import { AdminReportsController } from './api/admin-reports.controller.js';
import { ReportScope } from './api/report-scope.js';
import { SellerReportsController } from './api/seller-reports.controller.js';
import { ArchiveRetention } from './application/archive-retention.js';
import { EventInbox } from './application/event-inbox.js';
import { NightlyCheck } from './application/nightly-check.js';
import {
  ARCHIVE_REPOSITORY,
  type ArchiveRepository,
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
  STATEMENT_TOTALS_SOURCE,
  type StatementTotalsSource,
} from './application/ports.js';
import { Projections } from './application/projections.js';
import { Projector } from './application/projector.js';
import { StoreReports } from './application/store-reports.js';
import { AnalyticsJobs } from './infrastructure/analytics-jobs.js';
import {
  KyselyArchiveRepository,
  KyselyFactsRepository,
  KyselyReportsRepository,
} from './infrastructure/analytics.repositories.js';
import type { DB } from './infrastructure/database.types.js';
import { OnAnyEvent } from './infrastructure/on-any-event.js';

/**
 * Analytics module. Owns the `analytics` database schema; no other module may read its tables.
 * Owns: the event inbox and archive (`domain_events`, every event but the transient ones, kept 25
 * months), the order, line, claim and statement facts projected from it, read copies of store,
 * product and category names, the metric views Metabase and the store reports read, and the
 * nightly check's record. Publishes: none. Consumes: every event (`@Subscribes` to `*`). Asks
 * Orders (`OrderStatistics`) and Commission (`IssuedStatements`) for the totals the nightly check
 * compares, Sellers who may read a store's reports (`SellerAccess`) and whether a store exists
 * (`SellerDirectory`), and Platform the order of languages to name products in (`Languages`).
 * Runs the worker jobs `analytics.project` (every minute), `analytics.reconcile` (04:25 Cairo) and
 * `analytics.retention` (04:50 Cairo).
 */
@Module({
  imports: [
    DatabaseModule.forModule('analytics'),
    OrdersModule,
    CommissionModule,
    SellersModule,
    PlatformModule,
  ],
  controllers: [SellerReportsController, AdminReportsController, AdminAnalyticsController],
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
      useFactory: (db: ModuleDatabase<DB>) => new KyselyReportsRepository(db),
      inject: [ModuleDatabase],
    },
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
      useFactory: (archive: ArchiveRepository) => new EventInbox(archive),
      inject: [ARCHIVE_REPOSITORY],
    },
    {
      provide: Projections,
      useFactory: (facts: FactsRepository) => new Projections(facts),
      inject: [FACTS_REPOSITORY],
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
        reports: ReportsRepository,
        orders: OrderTotalsSource,
        statements: StatementTotalsSource,
        uow: UnitOfWork,
        reporter: FailureReporter,
      ) => new NightlyCheck(facts, reports, orders, statements, uow, reporter),
      inject: [
        FACTS_REPOSITORY,
        REPORTS_REPOSITORY,
        ORDER_TOTALS_SOURCE,
        STATEMENT_TOTALS_SOURCE,
        UNIT_OF_WORK,
        FAILURE_REPORTER,
      ],
    },
    {
      provide: ArchiveRetention,
      useFactory: (archive: ArchiveRepository, uow: UnitOfWork) =>
        new ArchiveRetention(archive, uow),
      inject: [ARCHIVE_REPOSITORY, UNIT_OF_WORK],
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
