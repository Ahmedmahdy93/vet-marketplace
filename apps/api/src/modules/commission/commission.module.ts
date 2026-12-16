import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { IdempotencyModule } from '../../shared/idempotency/index.js';
import { CatalogModule, CatalogTerms } from '../catalog/index.js';
import { PlatformModule, Settings, TaxRates } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminAdjustmentsController } from './api/admin-adjustments.controller.js';
import { AdminCommissionController } from './api/admin-commission.controller.js';
import { AdminStatementsController } from './api/admin-statements.controller.js';
import { CommissionScope } from './api/commission-scope.js';
import { SellerCommissionController } from './api/seller-commission.controller.js';
import { SellerStatementsController } from './api/seller-statements.controller.js';
import { CommissionRates } from './application/commission-rates.js';
import { CommissionTerms } from './application/commission-terms.js';
import { IssuedStatements } from './application/issued-statements.js';
import { OverdueStatements } from './application/overdue-statements.js';
import { SettlementPayments } from './application/settlement-payments.js';
import { StatementAdjustments } from './application/statement-adjustments.js';
import { StatementReads } from './application/statement-reads.js';
import { StatementRun } from './application/statement-run.js';
import {
  ADJUSTMENTS_REPOSITORY,
  type AdjustmentsRepository,
  AGREEMENTS_REPOSITORY,
  type AgreementsRepository,
  CATEGORY_TREE,
  type CategoryTree,
  EVENT_PUBLISHER,
  type EventPublisher,
  PAYMENTS_REPOSITORY,
  type PaymentsRepository,
  PROMO_PERIODS_REPOSITORY,
  type PromoPeriodsRepository,
  SELLER_ACCESS,
  SELLER_LOOKUP,
  type SellerLookup,
  SETTINGS_SOURCE,
  type SettingsSource,
  STANDINGS_REPOSITORY,
  type StandingsRepository,
  STATEMENT_QUEUE,
  type StatementQueue,
  STATEMENTS_REPOSITORY,
  type StatementsRepository,
  TRANSACTION_CLOCK,
  type TransactionClock,
  VAT_RATE_SOURCE,
  type VatRateSource,
} from './application/ports.js';
import { CatalogCategoryTree } from './infrastructure/category-tree.js';
import {
  KyselyAgreementsRepository,
  KyselyPromoPeriodsRepository,
  KyselyTransactionClock,
} from './infrastructure/commission.repositories.js';
import type { DB } from './infrastructure/database.types.js';
import { OnClaimClosed } from './infrastructure/on-claim-closed.js';
import { OnOrderClosed } from './infrastructure/on-order-closed.js';
import { OnSellerApproved } from './infrastructure/on-seller-approved.js';
import {
  KyselyAdjustmentsRepository,
  KyselyPaymentsRepository,
  KyselyStandingsRepository,
} from './infrastructure/settlements.repository.js';
import { BullStatementQueue, StatementJobs } from './infrastructure/statement-jobs.js';
import { KyselyStatementsRepository } from './infrastructure/statements.repository.js';

/**
 * Commission module ("Commission and Settlements"). Owns the `commission` database schema; no
 * other module may read its tables. Owns: commission agreements and promo periods (append-only
 * history), the percent in effect for a sale and its rounded amount, the monthly settlement
 * statements with their lines and adjustments (claim credits, corrections, carried credit), the
 * payments stores make against them and each store's settlement standing. Publishes:
 * AuditRecorded (every change of a seller's terms, every correction, payment and reversal, every
 * statement found overdue), SettlementIssued (a statement issued), SettlementPaymentRecorded (a
 * payment or a reversal, with the store's overdue count), SettlementOverdue (a statement unpaid
 * past its grace, with that count). Consumes: sellers.SellerApproved (opens the seller's first
 * terms from the platform settings), orders.OrderClosed (the lines a statement bills),
 * claims.ClaimClosed (the commission on a refund, credited back). Asks Platform for the settings
 * (`Settings`) and the VAT rate (`TaxRates`), Catalog for the category tree (`CatalogTerms`),
 * Sellers who may act for a seller (`SellerAccess`) and its name (`SellerDirectory`). Analytics
 * checks its statement facts against `IssuedStatements` every night. Runs the
 * worker jobs `commission.statement_run` (the 1st, 03:00 Cairo), `commission.statement` (one per
 * seller and month) and `commission.overdue` (daily, 03:30 Cairo).
 */
@Module({
  imports: [
    DatabaseModule.forModule('commission'),
    EventsModule.forModule('commission'),
    IdempotencyModule.forModule('commission'),
    SellersModule,
    CatalogModule,
    PlatformModule,
  ],
  controllers: [
    AdminCommissionController,
    SellerCommissionController,
    AdminStatementsController,
    SellerStatementsController,
    AdminAdjustmentsController,
  ],
  providers: [
    {
      provide: AGREEMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyAgreementsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: PROMO_PERIODS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyPromoPeriodsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: TRANSACTION_CLOCK,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyTransactionClock(db),
      inject: [ModuleDatabase],
    },
    {
      provide: CATEGORY_TREE,
      useFactory: (terms: CatalogTerms) => new CatalogCategoryTree(terms),
      inject: [CatalogTerms],
    },
    { provide: SETTINGS_SOURCE, useExisting: Settings },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: SELLER_LOOKUP, useExisting: SellerDirectory },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: CommissionTerms,
      useFactory: (
        agreements: AgreementsRepository,
        promos: PromoPeriodsRepository,
        clock: TransactionClock,
        settings: SettingsSource,
        categories: CategoryTree,
        sellers: SellerLookup,
        uow: UnitOfWork,
        events: EventPublisher,
      ) =>
        new CommissionTerms(agreements, promos, clock, settings, categories, sellers, uow, events),
      inject: [
        AGREEMENTS_REPOSITORY,
        PROMO_PERIODS_REPOSITORY,
        TRANSACTION_CLOCK,
        SETTINGS_SOURCE,
        CATEGORY_TREE,
        SELLER_LOOKUP,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: CommissionRates,
      useFactory: (
        agreements: AgreementsRepository,
        promos: PromoPeriodsRepository,
        categories: CategoryTree,
        settings: SettingsSource,
      ) => new CommissionRates(agreements, promos, categories, settings),
      inject: [AGREEMENTS_REPOSITORY, PROMO_PERIODS_REPOSITORY, CATEGORY_TREE, SETTINGS_SOURCE],
    },
    {
      provide: STATEMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyStatementsRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: VAT_RATE_SOURCE, useExisting: TaxRates },
    BullStatementQueue,
    { provide: STATEMENT_QUEUE, useExisting: BullStatementQueue },
    {
      provide: ADJUSTMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyAdjustmentsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: PAYMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyPaymentsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: STANDINGS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyStandingsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: StatementRun,
      useFactory: (
        statements: StatementsRepository,
        adjustments: AdjustmentsRepository,
        settings: SettingsSource,
        vat: VatRateSource,
        sellers: SellerLookup,
        queue: StatementQueue,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new StatementRun(statements, adjustments, settings, vat, sellers, queue, uow, events),
      inject: [
        STATEMENTS_REPOSITORY,
        ADJUSTMENTS_REPOSITORY,
        SETTINGS_SOURCE,
        VAT_RATE_SOURCE,
        SELLER_LOOKUP,
        STATEMENT_QUEUE,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: IssuedStatements,
      useFactory: (statements: StatementsRepository) => new IssuedStatements(statements),
      inject: [STATEMENTS_REPOSITORY],
    },
    {
      provide: StatementReads,
      useFactory: (
        statements: StatementsRepository,
        adjustments: AdjustmentsRepository,
        payments: PaymentsRepository,
      ) => new StatementReads(statements, adjustments, payments),
      inject: [STATEMENTS_REPOSITORY, ADJUSTMENTS_REPOSITORY, PAYMENTS_REPOSITORY],
    },
    {
      provide: StatementAdjustments,
      useFactory: (
        adjustments: AdjustmentsRepository,
        sellers: SellerLookup,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new StatementAdjustments(adjustments, sellers, uow, events),
      inject: [ADJUSTMENTS_REPOSITORY, SELLER_LOOKUP, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: SettlementPayments,
      useFactory: (
        statements: StatementsRepository,
        payments: PaymentsRepository,
        standings: StandingsRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new SettlementPayments(statements, payments, standings, uow, events),
      inject: [
        STATEMENTS_REPOSITORY,
        PAYMENTS_REPOSITORY,
        STANDINGS_REPOSITORY,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: OverdueStatements,
      useFactory: (
        statements: StatementsRepository,
        standings: StandingsRepository,
        settings: SettingsSource,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new OverdueStatements(statements, standings, settings, uow, events),
      inject: [
        STATEMENTS_REPOSITORY,
        STANDINGS_REPOSITORY,
        SETTINGS_SOURCE,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    StatementJobs,
    OnSellerApproved,
    OnOrderClosed,
    OnClaimClosed,
    CommissionScope,
  ],
  exports: [CommissionRates, IssuedStatements],
})
export class CommissionModule {}
