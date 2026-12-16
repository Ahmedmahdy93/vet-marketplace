import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { OBJECT_STORAGE } from '../../shared/storage/object-storage.js';
import { OrderLineDirectory, OrdersModule } from '../orders/index.js';
import { OrganizationAccess, OrganizationsModule } from '../organizations/index.js';
import { Languages, PlatformModule, Settings } from '../platform/index.js';
import { SellerAccess, SellersModule } from '../sellers/index.js';
import { AdminClaimsController } from './api/admin-claims.controller.js';
import { BuyerClaimsController } from './api/buyer-claims.controller.js';
import { ClaimScope } from './api/claim-scope.js';
import { SellerClaimsController } from './api/seller-claims.controller.js';
import { ClaimClosing } from './application/claim-closing.js';
import { ClaimCommands } from './application/claim-commands.js';
import { ClaimReads } from './application/claim-reads.js';
import {
  CLAIMS_REPOSITORY,
  type ClaimsRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_ORDER,
  type LanguageOrder,
  ORDER_SOURCE,
  type OrderSource,
  ORGANIZATION_ACCESS,
  PHOTO_STORAGE,
  type PhotoStorage,
  SELLER_ACCESS,
  SETTINGS_SOURCE,
  type SettingsSource,
} from './application/ports.js';
import { ClaimJobs } from './infrastructure/claim-jobs.js';
import { KyselyClaimsRepository } from './infrastructure/claims.repository.js';
import type { DB } from './infrastructure/database.types.js';

/**
 * Claims module. Owns the `claims` database schema; no other module may read its tables.
 * Owns: claims on defective or expired packs of a delivered order line, their photos, the store's
 * answer (refund, replace or reject), the buyer's dispute and staff's decision, and every step.
 * Publishes: ClaimOpened, ClaimResolved, ClaimDisputed, ClaimClosed (the answer that stands, which
 * Commission credits) and ClaimWithdrawn. Reads the order, its frozen lines and its delivery time
 * through Orders' `OrderLineDirectory`, the claim window from Platform's `Settings`, and who may act
 * for an organization or a store through `OrganizationAccess` and `SellerAccess`.
 */
@Module({
  imports: [
    DatabaseModule.forModule('claims'),
    EventsModule.forModule('claims'),
    OrdersModule,
    OrganizationsModule,
    SellersModule,
    PlatformModule,
  ],
  controllers: [BuyerClaimsController, SellerClaimsController, AdminClaimsController],
  providers: [
    {
      provide: CLAIMS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyClaimsRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: ORDER_SOURCE, useExisting: OrderLineDirectory },
    { provide: SETTINGS_SOURCE, useExisting: Settings },
    { provide: PHOTO_STORAGE, useExisting: OBJECT_STORAGE },
    { provide: ORGANIZATION_ACCESS, useExisting: OrganizationAccess },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: LANGUAGE_ORDER, useExisting: Languages },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: ClaimCommands,
      useFactory: (
        claims: ClaimsRepository,
        orders: OrderSource,
        settings: SettingsSource,
        storage: PhotoStorage,
        events: EventPublisher,
        uow: UnitOfWork,
      ) => new ClaimCommands(claims, orders, settings, storage, events, uow),
      inject: [
        CLAIMS_REPOSITORY,
        ORDER_SOURCE,
        SETTINGS_SOURCE,
        PHOTO_STORAGE,
        EVENT_PUBLISHER,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: ClaimClosing,
      useFactory: (claims: ClaimsRepository, commands: ClaimCommands) =>
        new ClaimClosing(claims, commands),
      inject: [CLAIMS_REPOSITORY, ClaimCommands],
    },
    {
      provide: ClaimReads,
      useFactory: (
        claims: ClaimsRepository,
        orders: OrderSource,
        languages: LanguageOrder,
        storage: PhotoStorage,
      ) => new ClaimReads(claims, orders, languages, storage),
      inject: [CLAIMS_REPOSITORY, ORDER_SOURCE, LANGUAGE_ORDER, PHOTO_STORAGE],
    },
    ClaimJobs,
    ClaimScope,
  ],
})
export class ClaimsModule {}
