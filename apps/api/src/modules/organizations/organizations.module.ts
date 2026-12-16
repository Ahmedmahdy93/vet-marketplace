import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { OBJECT_STORAGE } from '../../shared/storage/object-storage.js';
import { IdentityModule, UserDirectory } from '../identity/index.js';
import { FeatureSwitches, PlatformModule, Regions } from '../platform/index.js';
import { AddressesController } from './api/addresses.controller.js';
import { AdminOrganizationsController } from './api/admin-organizations.controller.js';
import { AdminVerificationsController } from './api/admin-verifications.controller.js';
import { DocumentsController } from './api/documents.controller.js';
import { InvitesController, JoinController } from './api/invites.controller.js';
import { MembersController } from './api/members.controller.js';
import { OrganizationScope } from './api/organization-scope.js';
import { OrganizationsController } from './api/organizations.controller.js';
import { VerificationController } from './api/verification.controller.js';
import { OrganizationAccess } from './application/access.js';
import { Addresses } from './application/addresses.js';
import { OrganizationDirectory } from './application/directory.js';
import { Documents } from './application/documents.js';
import { UserErasure } from './application/erasure.js';
import { Invites } from './application/invites.js';
import { Members } from './application/members.js';
import { OrganizationAdministration } from './application/organization-admin.js';
import { Organizations } from './application/organizations.js';
import { OrganizationStanding } from './application/standing.js';
import { BuyerVerification } from './application/verification.js';
import {
  ADDRESSES_REPOSITORY,
  type AddressesRepository,
  DOCUMENT_STORAGE,
  type DocumentStorage,
  DOCUMENTS_REPOSITORY,
  type DocumentsRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  FEATURE_CHECK,
  type FeatureCheck,
  INVITES_REPOSITORY,
  type InvitesRepository,
  MEMBER_DIRECTORY,
  type MemberDirectory,
  MEMBERS_REPOSITORY,
  type MembersRepository,
  ORGANIZATIONS_REPOSITORY,
  type OrganizationsRepository,
  REGION_CHECK,
  type RegionCheck,
  STATUS_CHANGES_REPOSITORY,
  type StatusChangesRepository,
  VERIFICATION_CHANGES_REPOSITORY,
  type VerificationChangesRepository,
} from './application/ports.js';
import type { DB } from './infrastructure/database.types.js';
import { OnUserErased } from './infrastructure/on-user-erased.js';
import {
  KyselyAddressesRepository,
  KyselyDocumentsRepository,
  KyselyInvitesRepository,
  KyselyMembersRepository,
  KyselyOrganizationsRepository,
  KyselyStatusChangesRepository,
  KyselyVerificationChangesRepository,
} from './infrastructure/organizations.repositories.js';

/**
 * Organizations module. Owns the `organizations` database schema; no other module may read its
 * tables. Owns: buyer organizations (clinics, shops, farms, consumers), buyer type, members and
 * invites, addresses, verification documents and history, staff blocks. Publishes:
 * OrganizationCreated, MemberJoined, MemberRoleChanged, MemberRemoved, BuyerVerificationRequested,
 * BuyerVerified, BuyerVerificationRejected, OrganizationBlocked, OrganizationUnblocked,
 * AuditRecorded. Consumes: identity.UserErased. Asks Identity for display names and account
 * status through `UserDirectory` and Platform for the buyer_verification switch.
 */
@Module({
  imports: [
    DatabaseModule.forModule('organizations'),
    EventsModule.forModule('organizations'),
    PlatformModule,
    IdentityModule,
  ],
  controllers: [
    OrganizationsController,
    MembersController,
    InvitesController,
    JoinController,
    AddressesController,
    DocumentsController,
    VerificationController,
    AdminVerificationsController,
    AdminOrganizationsController,
  ],
  providers: [
    {
      provide: ORGANIZATIONS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyOrganizationsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: MEMBERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyMembersRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: ADDRESSES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyAddressesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: DOCUMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyDocumentsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: INVITES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyInvitesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: MEMBER_DIRECTORY, useExisting: UserDirectory },
    {
      provide: VERIFICATION_CHANGES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyVerificationChangesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: FEATURE_CHECK, useExisting: FeatureSwitches },
    { provide: REGION_CHECK, useExisting: Regions },
    { provide: DOCUMENT_STORAGE, useExisting: OBJECT_STORAGE },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: OrganizationAccess,
      useFactory: (members: MembersRepository) => new OrganizationAccess(members),
      inject: [MEMBERS_REPOSITORY],
    },
    {
      provide: Organizations,
      useFactory: (
        organizations: OrganizationsRepository,
        members: MembersRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new Organizations(organizations, members, uow, events),
      inject: [ORGANIZATIONS_REPOSITORY, MEMBERS_REPOSITORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: Members,
      useFactory: (
        members: MembersRepository,
        organizations: OrganizationsRepository,
        directory: MemberDirectory,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new Members(members, organizations, directory, uow, events),
      inject: [
        MEMBERS_REPOSITORY,
        ORGANIZATIONS_REPOSITORY,
        MEMBER_DIRECTORY,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: Invites,
      useFactory: (
        invites: InvitesRepository,
        members: MembersRepository,
        organizations: OrganizationsRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new Invites(invites, members, organizations, uow, events),
      inject: [
        INVITES_REPOSITORY,
        MEMBERS_REPOSITORY,
        ORGANIZATIONS_REPOSITORY,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: Addresses,
      useFactory: (addresses: AddressesRepository, regions: RegionCheck, uow: UnitOfWork) =>
        new Addresses(addresses, regions, uow),
      inject: [ADDRESSES_REPOSITORY, REGION_CHECK, UNIT_OF_WORK],
    },
    {
      provide: Documents,
      useFactory: (documents: DocumentsRepository, storage: DocumentStorage, uow: UnitOfWork) =>
        new Documents(documents, storage, uow),
      inject: [DOCUMENTS_REPOSITORY, DOCUMENT_STORAGE, UNIT_OF_WORK],
    },
    {
      provide: BuyerVerification,
      useFactory: (
        organizations: OrganizationsRepository,
        documents: DocumentsRepository,
        changes: VerificationChangesRepository,
        features: FeatureCheck,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new BuyerVerification(organizations, documents, changes, features, uow, events),
      inject: [
        ORGANIZATIONS_REPOSITORY,
        DOCUMENTS_REPOSITORY,
        VERIFICATION_CHANGES_REPOSITORY,
        FEATURE_CHECK,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: UserErasure,
      useFactory: (
        members: MembersRepository,
        organizations: OrganizationsRepository,
        addresses: AddressesRepository,
      ) => new UserErasure(members, organizations, addresses),
      inject: [MEMBERS_REPOSITORY, ORGANIZATIONS_REPOSITORY, ADDRESSES_REPOSITORY],
    },
    {
      provide: OrganizationDirectory,
      useFactory: (
        organizations: OrganizationsRepository,
        members: MembersRepository,
        addresses: AddressesRepository,
      ) => new OrganizationDirectory(organizations, members, addresses),
      inject: [ORGANIZATIONS_REPOSITORY, MEMBERS_REPOSITORY, ADDRESSES_REPOSITORY],
    },
    {
      provide: STATUS_CHANGES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyStatusChangesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: OrganizationStanding,
      useFactory: (organizations: OrganizationsRepository) =>
        new OrganizationStanding(organizations),
      inject: [ORGANIZATIONS_REPOSITORY],
    },
    {
      provide: OrganizationAdministration,
      useFactory: (
        organizations: OrganizationsRepository,
        members: MembersRepository,
        addresses: AddressesRepository,
        documents: DocumentsRepository,
        verificationChanges: VerificationChangesRepository,
        statusChanges: StatusChangesRepository,
        directory: MemberDirectory,
        uow: UnitOfWork,
        events: EventPublisher,
      ) =>
        new OrganizationAdministration(
          organizations,
          members,
          addresses,
          documents,
          verificationChanges,
          statusChanges,
          directory,
          uow,
          events,
        ),
      inject: [
        ORGANIZATIONS_REPOSITORY,
        MEMBERS_REPOSITORY,
        ADDRESSES_REPOSITORY,
        DOCUMENTS_REPOSITORY,
        VERIFICATION_CHANGES_REPOSITORY,
        STATUS_CHANGES_REPOSITORY,
        MEMBER_DIRECTORY,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    OnUserErased,
    OrganizationScope,
  ],
  exports: [BuyerVerification, OrganizationDirectory, OrganizationAccess, OrganizationStanding],
})
export class OrganizationsModule {}
