import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { IdempotencyModule } from '../../shared/idempotency/index.js';
import { OBJECT_STORAGE } from '../../shared/storage/object-storage.js';
import { OrganizationAccess, OrganizationsModule } from '../organizations/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminPaymentsController } from './api/admin-payments.controller.js';
import { BuyerPaymentsController } from './api/buyer-payments.controller.js';
import { PaymentScope } from './api/payment-scope.js';
import { SellerPaymentsController } from './api/seller-payments.controller.js';
import { InstapayAccounts } from './application/instapay-accounts.js';
import { OrderPayments } from './application/order-payments.js';
import { PaymentCommands } from './application/payment-commands.js';
import { PaymentReads } from './application/payment-reads.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  INSTAPAY_ACCOUNTS_REPOSITORY,
  type InstapayAccountsRepository,
  ORGANIZATION_ACCESS,
  PAYMENTS_REPOSITORY,
  type PaymentsRepository,
  PROOF_STORAGE,
  type ProofStorage,
  SELLER_ACCESS,
  SELLER_SOURCE,
  type SellerSource,
} from './application/ports.js';
import type { DB } from './infrastructure/database.types.js';
import { OnOrderStep } from './infrastructure/on-order-step.js';
import {
  KyselyInstapayAccountsRepository,
  KyselyPaymentsRepository,
} from './infrastructure/payments.repositories.js';

/**
 * Payments module. Owns the `payments` database schema; no other module may read its tables.
 * Owns: one payment per order (cash on delivery or InstaPay, gateways later), the buyers' InstaPay
 * proofs and their review, confirmation and refunds, the sellers' InstaPay addresses and the
 * idempotency keys of proof uploads. Publishes: PaymentOpened, PaymentConfirmed, PaymentFailed,
 * PaymentRefundDue, PaymentRefunded, PaymentProofSubmitted, PaymentProofRejected and
 * AuditRecorded. Consumes Orders' delivered, rejected, cancelled and delivery-failed events.
 * Asks Sellers and Organizations who may act for them (`SellerAccess`, `OrganizationAccess`) and
 * whether a seller exists (`SellerDirectory`). Checkout opens the payments and Orders checks them
 * before an InstaPay order ships, both through `OrderPayments`.
 */
@Module({
  imports: [
    DatabaseModule.forModule('payments'),
    EventsModule.forModule('payments'),
    IdempotencyModule.forModule('payments'),
    SellersModule,
    OrganizationsModule,
  ],
  controllers: [BuyerPaymentsController, SellerPaymentsController, AdminPaymentsController],
  providers: [
    {
      provide: PAYMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyPaymentsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: INSTAPAY_ACCOUNTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyInstapayAccountsRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: PROOF_STORAGE, useExisting: OBJECT_STORAGE },
    { provide: SELLER_SOURCE, useExisting: SellerDirectory },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: ORGANIZATION_ACCESS, useExisting: OrganizationAccess },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: OrderPayments,
      useFactory: (
        payments: PaymentsRepository,
        accounts: InstapayAccountsRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new OrderPayments(payments, accounts, uow, events),
      inject: [PAYMENTS_REPOSITORY, INSTAPAY_ACCOUNTS_REPOSITORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: PaymentCommands,
      useFactory: (
        payments: PaymentsRepository,
        storage: ProofStorage,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new PaymentCommands(payments, storage, uow, events),
      inject: [PAYMENTS_REPOSITORY, PROOF_STORAGE, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: PaymentReads,
      useFactory: (payments: PaymentsRepository, storage: ProofStorage) =>
        new PaymentReads(payments, storage),
      inject: [PAYMENTS_REPOSITORY, PROOF_STORAGE],
    },
    {
      provide: InstapayAccounts,
      useFactory: (
        accounts: InstapayAccountsRepository,
        sellers: SellerSource,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new InstapayAccounts(accounts, sellers, uow, events),
      inject: [INSTAPAY_ACCOUNTS_REPOSITORY, SELLER_SOURCE, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    OnOrderStep,
    PaymentScope,
  ],
  exports: [OrderPayments],
})
export class PaymentsModule {}
