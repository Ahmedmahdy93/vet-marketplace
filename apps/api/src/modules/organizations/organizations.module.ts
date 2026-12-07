import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { OBJECT_STORAGE } from '../../shared/storage/object-storage.js';
import { PlatformModule, Regions } from '../platform/index.js';
import { AddressesController } from './api/addresses.controller.js';
import { DocumentsController } from './api/documents.controller.js';
import { OrganizationScope } from './api/organization-scope.js';
import { OrganizationsController } from './api/organizations.controller.js';
import { OrganizationAccess } from './application/access.js';
import { Addresses } from './application/addresses.js';
import { Documents } from './application/documents.js';
import { UserErasure } from './application/erasure.js';
import { Organizations } from './application/organizations.js';
import {
  ADDRESSES_REPOSITORY,
  type AddressesRepository,
  DOCUMENT_STORAGE,
  type DocumentStorage,
  DOCUMENTS_REPOSITORY,
  type DocumentsRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  MEMBERS_REPOSITORY,
  type MembersRepository,
  ORGANIZATIONS_REPOSITORY,
  type OrganizationsRepository,
  REGION_CHECK,
  type RegionCheck,
} from './application/ports.js';
import type { DB } from './infrastructure/database.types.js';
import { OnUserErased } from './infrastructure/on-user-erased.js';
import {
  KyselyAddressesRepository,
  KyselyDocumentsRepository,
  KyselyMembersRepository,
  KyselyOrganizationsRepository,
} from './infrastructure/organizations.repositories.js';

/**
 * Organizations module. Owns the `organizations` database schema; no other module may read its
 * tables. Owns: buyer organizations (clinics, shops, farms, consumers), buyer type, members,
 * addresses, verification documents. Publishes: OrganizationCreated, BuyerVerified. Consumes:
 * identity.UserErased.
 */
@Module({
  imports: [
    DatabaseModule.forModule('organizations'),
    EventsModule.forModule('organizations'),
    PlatformModule,
  ],
  controllers: [OrganizationsController, AddressesController, DocumentsController],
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
      provide: UserErasure,
      useFactory: (
        members: MembersRepository,
        organizations: OrganizationsRepository,
        addresses: AddressesRepository,
      ) => new UserErasure(members, organizations, addresses),
      inject: [MEMBERS_REPOSITORY, ORGANIZATIONS_REPOSITORY, ADDRESSES_REPOSITORY],
    },
    OnUserErased,
    OrganizationScope,
  ],
})
export class OrganizationsModule {}
