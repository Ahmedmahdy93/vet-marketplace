import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { IdempotencyModule } from '../../shared/idempotency/index.js';
import { CatalogImages, CatalogModule, CatalogProducts } from '../catalog/index.js';
import { OfferCatalog, OffersModule, StockReservations } from '../offers/index.js';
import { OrderPlacement, OrderReads, OrdersModule } from '../orders/index.js';
import { OrderPayments, PaymentsModule } from '../payments/index.js';
import {
  BuyerVerification,
  OrganizationAccess,
  OrganizationDirectory,
  OrganizationsModule,
  OrganizationStanding,
} from '../organizations/index.js';
import { FeatureSwitches, Languages, PlatformModule } from '../platform/index.js';
import { CartController } from './api/cart.controller.js';
import { CartScope } from './api/cart-scope.js';
import { CheckoutController } from './api/checkout.controller.js';
import { CartPricing } from './application/cart-pricing.js';
import { Carts } from './application/carts.js';
import { Checkouts } from './application/checkouts.js';
import {
  ADDRESS_BOOK,
  type AddressBook,
  CARTS_REPOSITORY,
  type CartsRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_ORDER,
  OFFER_SOURCE,
  type OfferSource,
  ORDER_HISTORY,
  ORDER_PLACER,
  type OrderHistory,
  type OrderPlacer,
  ORGANIZATION_ACCESS,
  PAYMENT_OPENER,
  type PaymentOpener,
  PRODUCT_IMAGE_URLS,
  PRODUCT_SOURCE,
  type ProductImageUrls,
  type ProductSource,
  STOCK_HOLDS,
  type StockHolds,
  SWITCH_CHECK,
  type SwitchCheck,
  STANDING_CHECK,
  type StandingCheck,
  VERIFICATION_CHECK,
  type VerificationCheck,
} from './application/ports.js';
import { KyselyCartsRepository } from './infrastructure/carts.repository.js';
import type { DB } from './infrastructure/database.types.js';

/**
 * Checkout module. Owns the `checkout` database schema; no other module may read its tables.
 * Owns: carts (one open cart per person and organization) and checkout, which splits a cart into
 * one order per seller in one transaction, and its idempotency keys. Publishes:
 * CheckoutCompleted. Asks Offers to re-check and hold the lines (`OfferCatalog`,
 * `StockReservations`), Catalog whether a product is still sold and its picture (`CatalogProducts`,
 * `CatalogImages`), Organizations for the addresses, the membership and the verification
 * (`OrganizationDirectory`, `OrganizationAccess`, `BuyerVerification`), Platform for the
 * verification switch and the language order (`FeatureSwitches`, `Languages`), Orders to
 * place the orders and read a past one (`OrderPlacement`, `OrderReads`), and Payments for the
 * methods each seller takes and to open each order's payment (`OrderPayments`).
 */
@Module({
  imports: [
    DatabaseModule.forModule('checkout'),
    EventsModule.forModule('checkout'),
    IdempotencyModule.forModule('checkout'),
    CatalogModule,
    OffersModule,
    OrdersModule,
    PaymentsModule,
    OrganizationsModule,
    PlatformModule,
  ],
  controllers: [CartController, CheckoutController],
  providers: [
    {
      provide: CARTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyCartsRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: OFFER_SOURCE, useExisting: OfferCatalog },
    { provide: STOCK_HOLDS, useExisting: StockReservations },
    { provide: PRODUCT_SOURCE, useExisting: CatalogProducts },
    { provide: PRODUCT_IMAGE_URLS, useExisting: CatalogImages },
    { provide: ADDRESS_BOOK, useExisting: OrganizationDirectory },
    { provide: VERIFICATION_CHECK, useExisting: BuyerVerification },
    { provide: STANDING_CHECK, useExisting: OrganizationStanding },
    { provide: SWITCH_CHECK, useExisting: FeatureSwitches },
    { provide: ORDER_PLACER, useExisting: OrderPlacement },
    { provide: ORDER_HISTORY, useExisting: OrderReads },
    { provide: PAYMENT_OPENER, useExisting: OrderPayments },
    { provide: ORGANIZATION_ACCESS, useExisting: OrganizationAccess },
    { provide: LANGUAGE_ORDER, useExisting: Languages },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: CartPricing,
      useFactory: (
        offers: OfferSource,
        products: ProductSource,
        addresses: AddressBook,
        switches: SwitchCheck,
        verification: VerificationCheck,
        standing: StandingCheck,
      ) => new CartPricing(offers, products, addresses, switches, verification, standing),
      inject: [
        OFFER_SOURCE,
        PRODUCT_SOURCE,
        ADDRESS_BOOK,
        SWITCH_CHECK,
        VERIFICATION_CHECK,
        STANDING_CHECK,
      ],
    },
    {
      provide: Carts,
      useFactory: (
        carts: CartsRepository,
        pricing: CartPricing,
        offers: OfferSource,
        products: ProductSource,
        images: ProductImageUrls,
        addresses: AddressBook,
        history: OrderHistory,
        payments: PaymentOpener,
        uow: UnitOfWork,
      ) => new Carts(carts, pricing, offers, products, images, addresses, history, payments, uow),
      inject: [
        CARTS_REPOSITORY,
        CartPricing,
        OFFER_SOURCE,
        PRODUCT_SOURCE,
        PRODUCT_IMAGE_URLS,
        ADDRESS_BOOK,
        ORDER_HISTORY,
        PAYMENT_OPENER,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: Checkouts,
      useFactory: (
        carts: CartsRepository,
        pricing: CartPricing,
        addresses: AddressBook,
        orders: OrderPlacer,
        stock: StockHolds,
        payments: PaymentOpener,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new Checkouts(carts, pricing, addresses, orders, stock, payments, uow, events),
      inject: [
        CARTS_REPOSITORY,
        CartPricing,
        ADDRESS_BOOK,
        ORDER_PLACER,
        STOCK_HOLDS,
        PAYMENT_OPENER,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    CartScope,
  ],
})
export class CheckoutModule {}
