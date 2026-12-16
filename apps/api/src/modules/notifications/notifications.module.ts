import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { uuidv7 } from '../../shared/ids/uuidv7.js';
import { MESSAGE_SENDERS } from '../../shared/messaging/index.js';
import { CatalogModule, CatalogProducts } from '../catalog/index.js';
import { ContactDirectory, IdentityModule } from '../identity/index.js';
import { OrderDirectory, OrdersModule } from '../orders/index.js';
import { OrganizationDirectory, OrganizationsModule } from '../organizations/index.js';
import { OrderPayments, PaymentsModule } from '../payments/index.js';
import { Languages, PlatformModule } from '../platform/index.js';
import { SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminNotificationsController } from './api/admin-notifications.controller.js';
import { Deliveries } from './application/deliveries.js';
import {
  CHANNEL_SENDERS,
  type ChannelSenders,
  CONTACT_LOOKUP,
  type ContactLookup,
  DELIVERIES_REPOSITORY,
  type DeliveriesRepository,
  DELIVERY_QUEUE,
  type DeliveryQueue,
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_DIRECTORY,
  type LanguageDirectory,
  ORDER_LOOKUP,
  type OrderLookup,
  ORGANIZATION_LOOKUP,
  type OrganizationLookup,
  PAYMENT_LOOKUP,
  type PaymentLookup,
  PRODUCT_LOOKUP,
  type ProductLookup,
  SELLER_LOOKUP,
  type SellerLookup,
  TEMPLATES_REPOSITORY,
  type TemplatesRepository,
} from './application/ports.js';
import { NotificationTemplates } from './application/templates.js';
import type { DB } from './infrastructure/database.types.js';
import { BullDeliveryQueue } from './infrastructure/delivery-queue.js';
import { DeliveryRelay } from './infrastructure/delivery-relay.js';
import { DeliverySender } from './infrastructure/delivery-sender.js';
import {
  KyselyDeliveriesRepository,
  KyselyTemplatesRepository,
} from './infrastructure/notifications.repositories.js';
import { OnNotifiableEvent } from './infrastructure/on-notifiable-event.js';
import { OnUserErased } from './infrastructure/on-user-erased.js';

/**
 * Notifications module. Owns the `notifications` database schema; no other module may read its
 * tables. Owns: the message templates (one translation row per language, the channels each goes
 * out on), the deliveries (one row per event, person and channel), the relay and the channel
 * jobs that send through the providers in `shared/messaging`. Publishes: AuditRecorded.
 * Consumes: sellers.SellerApproved|SellerSuspended|SellerReinstated|SellerClosed,
 * organizations.BuyerVerified|BuyerVerificationRejected, offers.StockLow, the order events
 * (orders.OrderPlaced|OrderAccepted|OrderRejected|OrderShipped|OrderDelivered|
 * OrderDeliveryFailed|OrderCancelled|OrderOverdue), the payment events
 * (payments.PaymentConfirmed|PaymentProofSubmitted|PaymentProofRejected|PaymentRefundDue|
 * PaymentRefunded), commission.SettlementIssued and identity.UserErased. Asks Identity for
 * contact details (`ContactDirectory`), Sellers and Organizations who to message
 * (`SellerDirectory`, `OrganizationDirectory`), Orders who an order concerns (`OrderDirectory`),
 * Payments where an InstaPay order is paid to (`OrderPayments`), Catalog for product names
 * (`CatalogProducts`) and Platform for the languages (`Languages`).
 */
@Module({
  imports: [
    DatabaseModule.forModule('notifications'),
    EventsModule.forModule('notifications'),
    IdentityModule,
    SellersModule,
    OrganizationsModule,
    OrdersModule,
    PaymentsModule,
    CatalogModule,
    PlatformModule,
  ],
  controllers: [AdminNotificationsController],
  providers: [
    {
      provide: TEMPLATES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyTemplatesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: DELIVERIES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyDeliveriesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: CONTACT_LOOKUP, useExisting: ContactDirectory },
    { provide: SELLER_LOOKUP, useExisting: SellerDirectory },
    { provide: ORGANIZATION_LOOKUP, useExisting: OrganizationDirectory },
    { provide: ORDER_LOOKUP, useExisting: OrderDirectory },
    { provide: PAYMENT_LOOKUP, useExisting: OrderPayments },
    { provide: PRODUCT_LOOKUP, useExisting: CatalogProducts },
    { provide: LANGUAGE_DIRECTORY, useExisting: Languages },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    { provide: CHANNEL_SENDERS, useExisting: MESSAGE_SENDERS },
    BullDeliveryQueue,
    { provide: DELIVERY_QUEUE, useExisting: BullDeliveryQueue },
    {
      provide: NotificationTemplates,
      useFactory: (
        templates: TemplatesRepository,
        languages: LanguageDirectory,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new NotificationTemplates(templates, languages, uow, events),
      inject: [TEMPLATES_REPOSITORY, LANGUAGE_DIRECTORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: Deliveries,
      useFactory: (
        templates: TemplatesRepository,
        deliveries: DeliveriesRepository,
        contacts: ContactLookup,
        sellers: SellerLookup,
        organizations: OrganizationLookup,
        orders: OrderLookup,
        payments: PaymentLookup,
        products: ProductLookup,
        languages: LanguageDirectory,
        senders: ChannelSenders,
        queue: DeliveryQueue,
        uow: UnitOfWork,
        events: EventPublisher,
      ) =>
        new Deliveries(
          templates,
          deliveries,
          contacts,
          sellers,
          organizations,
          orders,
          payments,
          products,
          languages,
          senders,
          queue,
          uow,
          events,
          () => uuidv7(),
        ),
      inject: [
        TEMPLATES_REPOSITORY,
        DELIVERIES_REPOSITORY,
        CONTACT_LOOKUP,
        SELLER_LOOKUP,
        ORGANIZATION_LOOKUP,
        ORDER_LOOKUP,
        PAYMENT_LOOKUP,
        PRODUCT_LOOKUP,
        LANGUAGE_DIRECTORY,
        CHANNEL_SENDERS,
        DELIVERY_QUEUE,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    OnNotifiableEvent,
    OnUserErased,
    DeliveryRelay,
    DeliverySender,
  ],
})
export class NotificationsModule {}
