import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { CatalogModule, CatalogProducts, CatalogTerms } from '../catalog/index.js';
import { CommissionModule, CommissionRates } from '../commission/index.js';
import {
  OrganizationAccess,
  OrganizationDirectory,
  OrganizationsModule,
} from '../organizations/index.js';
import { OrderPayments, PaymentsModule } from '../payments/index.js';
import { Languages, PlatformModule, Regions, Settings, TaxRates } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminOrdersController } from './api/admin-orders.controller.js';
import { BuyerOrdersController } from './api/buyer-orders.controller.js';
import { OrderScope } from './api/order-scope.js';
import { SellerOrdersController } from './api/seller-orders.controller.js';
import { OrderCommands } from './application/order-commands.js';
import { OrderDeadlines } from './application/order-deadlines.js';
import { OrderDirectory } from './application/order-directory.js';
import { OrderInvoices } from './application/order-invoices.js';
import { OrderLineDirectory } from './application/order-lines.js';
import { OrderStatistics } from './application/order-statistics.js';
import { OrderPlacement } from './application/order-placement.js';
import { OrderReads } from './application/order-reads.js';
import {
  COMMISSION_SOURCE,
  type CommissionSource,
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_ORDER,
  type LanguageOrder,
  ORDERS_REPOSITORY,
  type OrdersRepository,
  ORGANIZATION_ACCESS,
  ORGANIZATION_SOURCE,
  type OrganizationSource,
  PACK_UNIT_SOURCE,
  type PackUnitSource,
  PAYMENT_CHECK,
  type PaymentCheck,
  PRODUCT_SNAPSHOTS,
  type ProductSnapshots,
  REGION_NAME_SOURCE,
  type RegionNameSource,
  SELLER_ACCESS,
  SELLER_SOURCE,
  type SellerSource,
  SETTINGS_SOURCE,
  type SettingsSource,
  TAX_RATE_SOURCE,
  type TaxRateSource,
} from './application/ports.js';
import type { DB } from './infrastructure/database.types.js';
import { OrderJobs } from './infrastructure/order-jobs.js';
import { KyselyOrdersRepository } from './infrastructure/orders.repositories.js';

/**
 * Orders module. Owns the `orders` database schema; no other module may read its tables.
 * Owns: orders (one per seller of a checkout), their lines with the price, tier, VAT, commission,
 * lead time and product names frozen at checkout, the status history, the shipments and the late
 * flags. Publishes: OrderPlaced, OrderAccepted, OrderRejected, OrderShipped, OrderDelivered,
 * OrderDeliveryFailed, OrderCancelled, OrderClosed, OrderOverdue and AuditRecorded. Asks Catalog
 * for the products a line copies (`CatalogProducts`), Platform for the VAT percent of the day,
 * the language order and the order settings (`TaxRates`, `Languages`, `Settings`), Commission for
 * the percent in effect (`CommissionRates`), Sellers for the store's names, registers and address
 * and who may act for it (`SellerDirectory`, `SellerAccess`), Organizations for the buyer's name, tax
 * number and address and who may act for it (`OrganizationDirectory`, `OrganizationAccess`), and
 * Payments whether an InstaPay order's payment is in before it ships (`OrderPayments`); an
 * invoice prints the governorates' names from Platform (`Regions`) and the pack units' from Catalog
 * (`CatalogTerms`) in every language. Checkout
 * places orders through `OrderPlacement`; Notifications asks `OrderDirectory` who an order
 * concerns; Claims reads an order's lines and its delivery through `OrderLineDirectory`; Analytics
 * checks its facts every night against `OrderStatistics`.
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
    PaymentsModule,
  ],
  controllers: [BuyerOrdersController, SellerOrdersController, AdminOrdersController],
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
    { provide: REGION_NAME_SOURCE, useExisting: Regions },
    { provide: PACK_UNIT_SOURCE, useExisting: CatalogTerms },
    { provide: SETTINGS_SOURCE, useExisting: Settings },
    { provide: PAYMENT_CHECK, useExisting: OrderPayments },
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
      useFactory: (orders: OrdersRepository, payments: PaymentCheck) =>
        new OrderReads(orders, payments),
      inject: [ORDERS_REPOSITORY, PAYMENT_CHECK],
    },
    {
      provide: OrderInvoices,
      useFactory: (
        orders: OrdersRepository,
        languages: LanguageOrder,
        regions: RegionNameSource,
        packUnits: PackUnitSource,
        settings: SettingsSource,
      ) => new OrderInvoices(orders, languages, regions, packUnits, settings),
      inject: [
        ORDERS_REPOSITORY,
        LANGUAGE_ORDER,
        REGION_NAME_SOURCE,
        PACK_UNIT_SOURCE,
        SETTINGS_SOURCE,
      ],
    },
    {
      provide: OrderDirectory,
      useFactory: (orders: OrdersRepository) => new OrderDirectory(orders),
      inject: [ORDERS_REPOSITORY],
    },
    {
      provide: OrderLineDirectory,
      useFactory: (orders: OrdersRepository) => new OrderLineDirectory(orders),
      inject: [ORDERS_REPOSITORY],
    },
    {
      provide: OrderStatistics,
      useFactory: (orders: OrdersRepository) => new OrderStatistics(orders),
      inject: [ORDERS_REPOSITORY],
    },
    {
      provide: OrderCommands,
      useFactory: (
        orders: OrdersRepository,
        payments: PaymentCheck,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new OrderCommands(orders, payments, uow, events),
      inject: [ORDERS_REPOSITORY, PAYMENT_CHECK, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: OrderDeadlines,
      useFactory: (
        orders: OrdersRepository,
        settings: SettingsSource,
        commands: OrderCommands,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new OrderDeadlines(orders, settings, commands, uow, events),
      inject: [ORDERS_REPOSITORY, SETTINGS_SOURCE, OrderCommands, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    OrderJobs,
    OrderScope,
  ],
  exports: [OrderPlacement, OrderReads, OrderDirectory, OrderLineDirectory, OrderStatistics],
})
export class OrdersModule {}
