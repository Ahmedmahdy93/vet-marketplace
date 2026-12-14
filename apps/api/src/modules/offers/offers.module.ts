import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { CatalogModule, CatalogProducts } from '../catalog/index.js';
import { PlatformModule, Regions } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminOffersController } from './api/admin-offers.controller.js';
import { OfferScope } from './api/offer-scope.js';
import { OffersController } from './api/offers.controller.js';
import {
  AdminSellerOffersController,
  SellerOffersController,
} from './api/seller-offers.controller.js';
import { OfferCatalog } from './application/offer-catalog.js';
import { OfferEvents } from './application/offer-events.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  OFFERS_REPOSITORY,
  type OffersRepository,
  PRICE_TIERS_REPOSITORY,
  type PriceTiersRepository,
  PRODUCT_LOOKUP,
  type ProductLookup,
  REGION_CHECK,
  type RegionCheck,
  SELLER_ACCESS,
  SELLER_COPIES_REPOSITORY,
  SELLER_LOOKUP,
  type SellerCopiesRepository,
  type SellerLookup,
  STOCK_REPOSITORY,
  type StockRepository,
} from './application/ports.js';
import { SellerCopies } from './application/seller-copies.js';
import { SellerOffers } from './application/seller-offers.js';
import type { DB } from './infrastructure/database.types.js';
import {
  KyselyOffersRepository,
  KyselyPriceTiersRepository,
  KyselySellerCopiesRepository,
  KyselyStockRepository,
} from './infrastructure/offers.repositories.js';
import { OnSellerChanged } from './infrastructure/on-seller-changed.js';

/**
 * Offers module. Owns the `offers` database schema; no other module may read its tables.
 * Owns: seller offers on products (price, tiers, MOQ, lead time, expiry window, note), stock
 * levels, and read copies of each seller's status, score and delivery zones. Publishes:
 * OfferChanged (the whole offer and the governorates where it passes), StockLow. Consumes:
 * sellers.SellerUpdated|SellerApproved|SellerSuspended|SellerReinstated|SellerClosed. Asks Sellers
 * who may act for a seller (`SellerAccess`) and whether it is active (`SellerDirectory`), Catalog
 * whether a product is published (`CatalogProducts`), Platform whether a governorate exists.
 */
@Module({
  imports: [
    DatabaseModule.forModule('offers'),
    EventsModule.forModule('offers'),
    SellersModule,
    CatalogModule,
    PlatformModule,
  ],
  controllers: [
    SellerOffersController,
    AdminSellerOffersController,
    AdminOffersController,
    OffersController,
  ],
  providers: [
    {
      provide: OFFERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyOffersRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: PRICE_TIERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyPriceTiersRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: STOCK_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyStockRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: SELLER_COPIES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySellerCopiesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: SELLER_LOOKUP, useExisting: SellerDirectory },
    { provide: PRODUCT_LOOKUP, useExisting: CatalogProducts },
    { provide: REGION_CHECK, useExisting: Regions },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: OfferEvents,
      useFactory: (
        events: EventPublisher,
        offers: OffersRepository,
        tiers: PriceTiersRepository,
        stock: StockRepository,
        sellers: SellerCopiesRepository,
      ) => new OfferEvents(events, offers, tiers, stock, sellers),
      inject: [
        EVENT_PUBLISHER,
        OFFERS_REPOSITORY,
        PRICE_TIERS_REPOSITORY,
        STOCK_REPOSITORY,
        SELLER_COPIES_REPOSITORY,
      ],
    },
    {
      provide: SellerOffers,
      useFactory: (
        offers: OffersRepository,
        tiers: PriceTiersRepository,
        stock: StockRepository,
        copies: SellerCopiesRepository,
        sellers: SellerLookup,
        products: ProductLookup,
        uow: UnitOfWork,
        events: OfferEvents,
      ) => new SellerOffers(offers, tiers, stock, copies, sellers, products, uow, events),
      inject: [
        OFFERS_REPOSITORY,
        PRICE_TIERS_REPOSITORY,
        STOCK_REPOSITORY,
        SELLER_COPIES_REPOSITORY,
        SELLER_LOOKUP,
        PRODUCT_LOOKUP,
        UNIT_OF_WORK,
        OfferEvents,
      ],
    },
    {
      provide: OfferCatalog,
      useFactory: (
        offers: OffersRepository,
        tiers: PriceTiersRepository,
        stock: StockRepository,
        sellers: SellerCopiesRepository,
        regions: RegionCheck,
      ) => new OfferCatalog(offers, tiers, stock, sellers, regions),
      inject: [
        OFFERS_REPOSITORY,
        PRICE_TIERS_REPOSITORY,
        STOCK_REPOSITORY,
        SELLER_COPIES_REPOSITORY,
        REGION_CHECK,
      ],
    },
    {
      provide: SellerCopies,
      useFactory: (
        copies: SellerCopiesRepository,
        offers: OffersRepository,
        uow: UnitOfWork,
        events: OfferEvents,
      ) => new SellerCopies(copies, offers, uow, events),
      inject: [SELLER_COPIES_REPOSITORY, OFFERS_REPOSITORY, UNIT_OF_WORK, OfferEvents],
    },
    OnSellerChanged,
    OfferScope,
  ],
  exports: [OfferCatalog],
})
export class OffersModule {}
