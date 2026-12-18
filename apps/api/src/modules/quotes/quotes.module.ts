import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { IdempotencyModule } from '../../shared/idempotency/index.js';
import { CatalogModule, CatalogProducts } from '../catalog/index.js';
import { OfferCatalog, OffersModule, StockReservations } from '../offers/index.js';
import { OrderPlacement, OrdersModule } from '../orders/index.js';
import {
  BuyerVerification,
  OrganizationAccess,
  OrganizationDirectory,
  OrganizationsModule,
  OrganizationStanding,
} from '../organizations/index.js';
import { OrderPayments, PaymentsModule } from '../payments/index.js';
import { FeatureSwitches, Languages, PlatformModule } from '../platform/index.js';
import { SellerAccess, SellersModule } from '../sellers/index.js';
import { AdminQuotesController } from './api/admin-quotes.controller.js';
import { BuyerQuotesController } from './api/buyer-quotes.controller.js';
import { QuoteScope } from './api/quote-scope.js';
import { SellerQuotesController } from './api/seller-quotes.controller.js';
import { BuyerChecks } from './application/buyer-checks.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_ORDER,
  type LanguageOrder,
  OFFER_SOURCE,
  type OfferSource,
  ORDER_PLACER,
  type OrderPlacer,
  ORGANIZATION_ACCESS,
  ORGANIZATION_SOURCE,
  type OrganizationSource,
  PAYMENT_OPENER,
  type PaymentOpener,
  PRODUCT_SOURCE,
  type ProductSource,
  QUOTES_REPOSITORY,
  type QuotesRepository,
  SELLER_ACCESS,
  STOCK_HOLDS,
  type StockHolds,
  SWITCH_CHECK,
  type SwitchCheck,
  STANDING_CHECK,
  type StandingCheck,
  VERIFICATION_CHECK,
  type VerificationCheck,
} from './application/ports.js';
import { QuoteAcceptance } from './application/quote-acceptance.js';
import { QuoteExpiry } from './application/quote-expiry.js';
import { QuoteReads } from './application/quote-reads.js';
import { QuoteRequests } from './application/quote-requests.js';
import { QuoteSteps } from './application/quote-steps.js';
import { SellerQuotes } from './application/seller-quotes.js';
import type { DB } from './infrastructure/database.types.js';
import { QuoteJobs } from './infrastructure/quote-jobs.js';
import { KyselyQuotesRepository } from './infrastructure/quotes.repository.js';

/**
 * Quotes module. Owns the `quotes` database schema; no other module may read its tables.
 * Owns: requests for quote (a buyer asks up to five stores for a price on up to twenty products),
 * one quote per store priced on its own offers, revisions, expiry, and turning an accepted quote
 * into an order. Publishes: QuoteRequested, QuoteSubmitted, QuoteDeclined, QuoteWithdrawn,
 * QuoteAccepted, QuoteRejected, QuoteExpired and QuoteCancelled. Asks Offers which stores can sell
 * the products to the address and checks each line (`OfferCatalog`), Catalog which products are on
 * sale (`CatalogProducts`), Organizations for the buyer's name and address, Platform for the
 * `quotes` and `buyer_verification` switches; an acceptance places the order through Orders'
 * `OrderPlacement`, holds stock through Offers' `StockReservations` and opens the payment through
 * Payments' `OrderPayments`, in one transaction.
 */
@Module({
  imports: [
    DatabaseModule.forModule('quotes'),
    EventsModule.forModule('quotes'),
    IdempotencyModule.forModule('quotes'),
    CatalogModule,
    OffersModule,
    OrdersModule,
    PaymentsModule,
    OrganizationsModule,
    SellersModule,
    PlatformModule,
  ],
  controllers: [BuyerQuotesController, SellerQuotesController, AdminQuotesController],
  providers: [
    {
      provide: QUOTES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyQuotesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: OFFER_SOURCE, useExisting: OfferCatalog },
    { provide: STOCK_HOLDS, useExisting: StockReservations },
    { provide: PRODUCT_SOURCE, useExisting: CatalogProducts },
    { provide: ORGANIZATION_SOURCE, useExisting: OrganizationDirectory },
    { provide: VERIFICATION_CHECK, useExisting: BuyerVerification },
    { provide: STANDING_CHECK, useExisting: OrganizationStanding },
    { provide: SWITCH_CHECK, useExisting: FeatureSwitches },
    { provide: ORDER_PLACER, useExisting: OrderPlacement },
    { provide: PAYMENT_OPENER, useExisting: OrderPayments },
    { provide: ORGANIZATION_ACCESS, useExisting: OrganizationAccess },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: LANGUAGE_ORDER, useExisting: Languages },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: QuoteSteps,
      useFactory: (repo: QuotesRepository, events: EventPublisher) => new QuoteSteps(repo, events),
      inject: [QUOTES_REPOSITORY, EVENT_PUBLISHER],
    },
    {
      provide: BuyerChecks,
      useFactory: (
        switches: SwitchCheck,
        verification: VerificationCheck,
        standing: StandingCheck,
      ) => new BuyerChecks(switches, verification, standing),
      inject: [SWITCH_CHECK, VERIFICATION_CHECK, STANDING_CHECK],
    },
    {
      provide: QuoteRequests,
      useFactory: (
        repo: QuotesRepository,
        steps: QuoteSteps,
        offers: OfferSource,
        products: ProductSource,
        organizations: OrganizationSource,
        buyers: BuyerChecks,
        uow: UnitOfWork,
      ) => new QuoteRequests(repo, steps, offers, products, organizations, buyers, uow),
      inject: [
        QUOTES_REPOSITORY,
        QuoteSteps,
        OFFER_SOURCE,
        PRODUCT_SOURCE,
        ORGANIZATION_SOURCE,
        BuyerChecks,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: SellerQuotes,
      useFactory: (
        repo: QuotesRepository,
        steps: QuoteSteps,
        offers: OfferSource,
        products: ProductSource,
        switches: SwitchCheck,
        uow: UnitOfWork,
      ) => new SellerQuotes(repo, steps, offers, products, switches, uow),
      inject: [
        QUOTES_REPOSITORY,
        QuoteSteps,
        OFFER_SOURCE,
        PRODUCT_SOURCE,
        SWITCH_CHECK,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: QuoteAcceptance,
      useFactory: (
        repo: QuotesRepository,
        steps: QuoteSteps,
        offers: OfferSource,
        stock: StockHolds,
        products: ProductSource,
        organizations: OrganizationSource,
        buyers: BuyerChecks,
        orders: OrderPlacer,
        payments: PaymentOpener,
        uow: UnitOfWork,
      ) =>
        new QuoteAcceptance(
          repo,
          steps,
          offers,
          stock,
          products,
          organizations,
          buyers,
          orders,
          payments,
          uow,
        ),
      inject: [
        QUOTES_REPOSITORY,
        QuoteSteps,
        OFFER_SOURCE,
        STOCK_HOLDS,
        PRODUCT_SOURCE,
        ORGANIZATION_SOURCE,
        BuyerChecks,
        ORDER_PLACER,
        PAYMENT_OPENER,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: QuoteExpiry,
      useFactory: (repo: QuotesRepository, steps: QuoteSteps, uow: UnitOfWork) =>
        new QuoteExpiry(repo, steps, uow),
      inject: [QUOTES_REPOSITORY, QuoteSteps, UNIT_OF_WORK],
    },
    {
      provide: QuoteReads,
      useFactory: (
        repo: QuotesRepository,
        products: ProductSource,
        offers: OfferSource,
        languages: LanguageOrder,
        payments: PaymentOpener,
      ) => new QuoteReads(repo, products, offers, languages, payments),
      inject: [QUOTES_REPOSITORY, PRODUCT_SOURCE, OFFER_SOURCE, LANGUAGE_ORDER, PAYMENT_OPENER],
    },
    QuoteJobs,
    QuoteScope,
  ],
})
export class QuotesModule {}
