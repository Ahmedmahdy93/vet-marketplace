import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { IdentityModule, UserDirectory } from '../identity/index.js';
import { PlatformModule, Regions } from '../platform/index.js';
import { AdminSellersController } from './api/admin-sellers.controller.js';
import { SellerInvitesController, SellerJoinController } from './api/invites.controller.js';
import { SellerMembersController } from './api/members.controller.js';
import { SellerScope } from './api/seller-scope.js';
import { SellersController } from './api/sellers.controller.js';
import { SellerAccess } from './application/access.js';
import { SellerAdministration } from './application/administration.js';
import { SellerDirectory } from './application/directory.js';
import { UserErasure } from './application/erasure.js';
import { Invites } from './application/invites.js';
import { Members } from './application/members.js';
import {
  DELIVERY_ZONES_REPOSITORY,
  type DeliveryZonesRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  INVITES_REPOSITORY,
  type InvitesRepository,
  MEMBER_DIRECTORY,
  type MemberDirectory,
  MEMBERS_REPOSITORY,
  type MembersRepository,
  REGION_CHECK,
  type RegionCheck,
  SELLERS_REPOSITORY,
  type SellersRepository,
  SETTLEMENT_STANDINGS_REPOSITORY,
  type SettlementStandingsRepository,
  STATUS_CHANGES_REPOSITORY,
  type StatusChangesRepository,
} from './application/ports.js';
import { SellerEvents } from './application/seller-events.js';
import { Sellers } from './application/sellers.js';
import { SettlementStandings } from './application/settlement-standings.js';
import type { DB } from './infrastructure/database.types.js';
import { OnSettlementStanding } from './infrastructure/on-settlement-standing.js';
import { OnUserErased } from './infrastructure/on-user-erased.js';
import {
  KyselyDeliveryZonesRepository,
  KyselyInvitesRepository,
  KyselyMembersRepository,
  KyselySellersRepository,
  KyselySettlementStandingsRepository,
  KyselyStatusChangesRepository,
} from './infrastructure/sellers.repositories.js';

/**
 * Sellers module. Owns the `sellers` database schema; no other module may read its tables.
 * Owns: seller profiles, location, delivery regions and fees, team members, status and its
 * history, tax and VAT registration, and a copy of each seller's settlement standing. Publishes:
 * SellerUpdated, SellerApproved, SellerSuspended, SellerReinstated, SellerClosed (each with the
 * seller's whole state; a suspension and a reinstatement also say whether staff or the settlement
 * moved it), MemberJoined, MemberRoleChanged, MemberRemoved, AuditRecorded. Consumes:
 * identity.UserErased; commission.SettlementOverdue and commission.SettlementPaymentRecorded
 * (suspends a store with a new overdue statement and reinstates it once none is left). Asks
 * Identity for display names through `UserDirectory` and Platform for the governorates through
 * `Regions`. Other modules bind ports to `SellerAccess` (who may act for a seller) and
 * `SellerDirectory`.
 */
@Module({
  imports: [
    DatabaseModule.forModule('sellers'),
    EventsModule.forModule('sellers'),
    PlatformModule,
    IdentityModule,
  ],
  controllers: [
    SellersController,
    SellerMembersController,
    SellerInvitesController,
    SellerJoinController,
    AdminSellersController,
  ],
  providers: [
    {
      provide: SELLERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySellersRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: DELIVERY_ZONES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyDeliveryZonesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: MEMBERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyMembersRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: INVITES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyInvitesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: STATUS_CHANGES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyStatusChangesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: MEMBER_DIRECTORY, useExisting: UserDirectory },
    { provide: REGION_CHECK, useExisting: Regions },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: SellerEvents,
      useFactory: (events: EventPublisher, zones: DeliveryZonesRepository) =>
        new SellerEvents(events, zones),
      inject: [EVENT_PUBLISHER, DELIVERY_ZONES_REPOSITORY],
    },
    {
      provide: SellerAccess,
      useFactory: (members: MembersRepository) => new SellerAccess(members),
      inject: [MEMBERS_REPOSITORY],
    },
    {
      provide: Sellers,
      useFactory: (
        sellers: SellersRepository,
        zones: DeliveryZonesRepository,
        members: MembersRepository,
        regions: RegionCheck,
        uow: UnitOfWork,
        events: SellerEvents,
      ) => new Sellers(sellers, zones, members, regions, uow, events),
      inject: [
        SELLERS_REPOSITORY,
        DELIVERY_ZONES_REPOSITORY,
        MEMBERS_REPOSITORY,
        REGION_CHECK,
        UNIT_OF_WORK,
        SellerEvents,
      ],
    },
    {
      provide: SellerAdministration,
      useFactory: (
        sellers: SellersRepository,
        zones: DeliveryZonesRepository,
        changes: StatusChangesRepository,
        uow: UnitOfWork,
        events: SellerEvents,
      ) => new SellerAdministration(sellers, zones, changes, uow, events),
      inject: [
        SELLERS_REPOSITORY,
        DELIVERY_ZONES_REPOSITORY,
        STATUS_CHANGES_REPOSITORY,
        UNIT_OF_WORK,
        SellerEvents,
      ],
    },
    {
      provide: Members,
      useFactory: (
        members: MembersRepository,
        sellers: SellersRepository,
        directory: MemberDirectory,
        uow: UnitOfWork,
        events: SellerEvents,
      ) => new Members(members, sellers, directory, uow, events),
      inject: [
        MEMBERS_REPOSITORY,
        SELLERS_REPOSITORY,
        MEMBER_DIRECTORY,
        UNIT_OF_WORK,
        SellerEvents,
      ],
    },
    {
      provide: Invites,
      useFactory: (
        invites: InvitesRepository,
        members: MembersRepository,
        sellers: SellersRepository,
        zones: DeliveryZonesRepository,
        uow: UnitOfWork,
        events: SellerEvents,
      ) => new Invites(invites, members, sellers, zones, uow, events),
      inject: [
        INVITES_REPOSITORY,
        MEMBERS_REPOSITORY,
        SELLERS_REPOSITORY,
        DELIVERY_ZONES_REPOSITORY,
        UNIT_OF_WORK,
        SellerEvents,
      ],
    },
    {
      provide: UserErasure,
      useFactory: (members: MembersRepository) => new UserErasure(members),
      inject: [MEMBERS_REPOSITORY],
    },
    {
      provide: SellerDirectory,
      useFactory: (
        sellers: SellersRepository,
        zones: DeliveryZonesRepository,
        members: MembersRepository,
      ) => new SellerDirectory(sellers, zones, members),
      inject: [SELLERS_REPOSITORY, DELIVERY_ZONES_REPOSITORY, MEMBERS_REPOSITORY],
    },
    {
      provide: SETTLEMENT_STANDINGS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySettlementStandingsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: SettlementStandings,
      useFactory: (
        sellers: SellersRepository,
        changes: StatusChangesRepository,
        standings: SettlementStandingsRepository,
        uow: UnitOfWork,
        events: SellerEvents,
      ) => new SettlementStandings(sellers, changes, standings, uow, events),
      inject: [
        SELLERS_REPOSITORY,
        STATUS_CHANGES_REPOSITORY,
        SETTLEMENT_STANDINGS_REPOSITORY,
        UNIT_OF_WORK,
        SellerEvents,
      ],
    },
    OnUserErased,
    OnSettlementStanding,
    SellerScope,
  ],
  exports: [SellerAccess, SellerDirectory],
})
export class SellersModule {}
