import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { CatalogModule, CatalogProducts } from '../catalog/index.js';
import { CommissionModule, CommissionRates } from '../commission/index.js';
import {
  OrganizationAccess,
  OrganizationDirectory,
  OrganizationsModule,
} from '../organizations/index.js';
import { Languages, PlatformModule, TaxRates } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { BuyerOrdersController } from './api/buyer-orders.controller.js';
import { OrderScope } from './api/order-scope.js';
import { SellerOrdersController } from './api/seller-orders.controller.js';
import { OrderPlacement } from './application/order-placement.js';
import { OrderReads } from './application/order-reads.js';
import {
  COMMISSION_SOURCE,
  type CommissionSource,
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_ORDER,
  ORDERS_REPOSITORY,
  type OrdersRepository,
  ORGANIZATION_ACCESS,
  ORGANIZATION_SOURCE,
  type OrganizationSource,
  PRODUCT_SNAPSHOTS,
  type ProductSnapshots,
  SELLER_ACCESS,
  SELLER_SOURCE,
  type SellerSource,
  TAX_RATE_SOURCE,
  type TaxRateSource,
} from './application/ports.js';
import type { DB } from './infrastructure/database.types.js';
import { KyselyOrdersRepository } from './infrastructure/orders.repositories.js';

/**
 * Orders module. Owns the `orders` database schema; no other module may read its tables.
 * Owns: orders (one per seller of a checkout), their lines with the price, tier, VAT, commission
 * and product names frozen at checkout, the status history; later the shipments. Publishes:
 * OrderPlaced; later OrderAccepted, OrderRejected, OrderShipped, OrderDelivered,
 * OrderDeliveryFailed, OrderCancelled, OrderClosed. Asks Catalog for the products a line copies
 * (`CatalogProducts`), Platform for the VAT percent of the day and the language order
 * (`TaxRates`, `Languages`), Commission for the percent in effect (`CommissionRates`), Sellers
 * for the store's name and tax number and who may act for it (`SellerDirectory`,
 * `SellerAccess`), Organizations for the buyer's name, tax number and address and who may act
 * for it (`OrganizationDirectory`, `OrganizationAccess`).
 */
@Module({
  imports: [
    DatabaseModule.forModule('orders'),
    EventsModule.forModule('orders'),
    CatalogModule,
    PlatformModule,
    CommissionModule,
    SellersModule,
    OrganizationsModule,
  ],
  controllers: [BuyerOrdersController, SellerOrdersController],
  providers: [
    {
      provide: ORDERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyOrdersRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: PRODUCT_SNAPSHOTS, useExisting: CatalogProducts },
    { provide: TAX_RATE_SOURCE, useExisting: TaxRates },
    { provide: COMMISSION_SOURCE, useExisting: CommissionRates },
    { provide: SELLER_SOURCE, useExisting: SellerDirectory },
    { provide: ORGANIZATION_SOURCE, useExisting: OrganizationDirectory },
    { provide: ORGANIZATION_ACCESS, useExisting: OrganizationAccess },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: LANGUAGE_ORDER, useExisting: Languages },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: OrderPlacement,
      useFactory: (
        orders: OrdersRepository,
        products: ProductSnapshots,
        taxRates: TaxRateSource,
        commission: CommissionSource,
        sellers: SellerSource,
        organizations: OrganizationSource,
        uow: UnitOfWork,
        events: EventPublisher,
      ) =>
        new OrderPlacement(
          orders,
          products,
          taxRates,
          commission,
          sellers,
          organizations,
          uow,
          events,
        ),
      inject: [
        ORDERS_REPOSITORY,
        PRODUCT_SNAPSHOTS,
        TAX_RATE_SOURCE,
        COMMISSION_SOURCE,
        SELLER_SOURCE,
        ORGANIZATION_SOURCE,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: OrderReads,
      useFactory: (orders: OrdersRepository) => new OrderReads(orders),
      inject: [ORDERS_REPOSITORY],
    },
    OrderScope,
  ],
  exports: [OrderPlacement, OrderReads],
})
export class OrdersModule {}
