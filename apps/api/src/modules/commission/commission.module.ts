import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { CatalogModule, CatalogTerms } from '../catalog/index.js';
import { PlatformModule, Settings } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminCommissionController } from './api/admin-commission.controller.js';
import { CommissionScope } from './api/commission-scope.js';
import { SellerCommissionController } from './api/seller-commission.controller.js';
import { CommissionRates } from './application/commission-rates.js';
import { CommissionTerms } from './application/commission-terms.js';
import {
  AGREEMENTS_REPOSITORY,
  type AgreementsRepository,
  CATEGORY_TREE,
  type CategoryTree,
  EVENT_PUBLISHER,
  type EventPublisher,
  PROMO_PERIODS_REPOSITORY,
  type PromoPeriodsRepository,
  SELLER_ACCESS,
  SELLER_LOOKUP,
  type SellerLookup,
  SETTINGS_SOURCE,
  type SettingsSource,
  TRANSACTION_CLOCK,
  type TransactionClock,
} from './application/ports.js';
import { CatalogCategoryTree } from './infrastructure/category-tree.js';
import {
  KyselyAgreementsRepository,
  KyselyPromoPeriodsRepository,
  KyselyTransactionClock,
} from './infrastructure/commission.repositories.js';
import type { DB } from './infrastructure/database.types.js';
import { OnSellerApproved } from './infrastructure/on-seller-approved.js';

/**
 * Commission module. Owns the `commission` database schema; no other module may read its tables.
 * Owns: commission agreements and promo periods (append-only history), the percent in effect for
 * a sale and its rounded amount; later the monthly statements, adjustments and seller payments.
 * Publishes: AuditRecorded (every change of a seller's terms); later SettlementIssued,
 * SettlementPaymentRecorded, SettlementOverdue. Consumes: sellers.SellerApproved (opens the
 * seller's first terms from the platform settings). Asks Platform for the settings (`Settings`),
 * Catalog for the category tree (`CatalogTerms`), Sellers who may act for a seller
 * (`SellerAccess`) and whether it exists (`SellerDirectory`).
 */
@Module({
  imports: [
    DatabaseModule.forModule('commission'),
    EventsModule.forModule('commission'),
    SellersModule,
    CatalogModule,
    PlatformModule,
  ],
  controllers: [AdminCommissionController, SellerCommissionController],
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
    OnSellerApproved,
    CommissionScope,
  ],
  exports: [CommissionRates],
})
export class CommissionModule {}
