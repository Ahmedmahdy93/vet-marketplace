import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import {
  type Address,
  ERASED_ORGANIZATION_NAME,
  isBuyerType,
  isMemberRole,
  isVerificationStatus,
  type Membership,
  type Organization,
} from '../domain/organization.js';
import { isDocumentKind, type VerificationDocument } from '../domain/verification-document.js';
import type {
  AddressChanges,
  AddressesRepository,
  DocumentsRepository,
  MembersRepository,
  NewAddress,
  NewDocument,
  NewOrganization,
  OrganizationChanges,
  OrganizationsRepository,
} from '../application/ports.js';
import type {
  Addresses,
  DB,
  Members,
  Organizations,
  VerificationDocuments,
} from './database.types.js';

function toOrganization(row: Selectable<Organizations>): Organization {
  return {
    id: row.id,
    name: row.name,
    buyerType: isBuyerType(row.buyerType) ? row.buyerType : 'consumer',
    taxNumber: row.taxNumber,
    verificationStatus: isVerificationStatus(row.verificationStatus)
      ? row.verificationStatus
      : 'unverified',
    version: Number(row.version),
    createdAt: row.createdAt,
  };
}

function toMembership(row: Selectable<Members>): Membership {
  return {
    organizationId: row.organizationId,
    userId: row.userId,
    role: isMemberRole(row.role) ? row.role : 'member',
    joinedAt: row.joinedAt,
  };
}

function toAddress(row: Selectable<Addresses>): Address {
  return {
    id: row.id,
    organizationId: row.organizationId,
    label: row.label,
    regionCode: row.regionCode,
    city: row.city,
    addressLine: row.addressLine,
    contactName: row.contactName,
    phone: row.phone,
    isDefault: row.isDefault,
    createdAt: row.createdAt,
  };
}

export class KyselyOrganizationsRepository implements OrganizationsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(organization: NewOrganization): Promise<Organization> {
    const row = await this.db.query
      .insertInto('organizations')
      .values({
        name: organization.name,
        buyerType: organization.buyerType,
        taxNumber: organization.taxNumber,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toOrganization(row);
  }

  async findById(id: string): Promise<Organization | undefined> {
    const row = await this.db.query
      .selectFrom('organizations')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toOrganization(row);
  }

  async findByIds(ids: readonly string[]): Promise<readonly Organization[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('organizations')
      .selectAll()
      .where('id', 'in', [...ids])
      .execute();
    return rows.map(toOrganization);
  }

  async update(
    id: string,
    changes: OrganizationChanges,
    expectedVersion: number,
    now: Date,
  ): Promise<Organization | undefined> {
    const row = await this.db.query
      .updateTable('organizations')
      .set({
        ...(changes.name === undefined ? {} : { name: changes.name }),
        ...(changes.taxNumber === undefined ? {} : { taxNumber: changes.taxNumber }),
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('id', '=', id)
      .where('version', '=', String(expectedVersion))
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toOrganization(row);
  }

  async anonymize(id: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('organizations')
      .set({ name: ERASED_ORGANIZATION_NAME, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .execute();
  }
}

export class KyselyMembersRepository implements MembersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async count(organizationId: string): Promise<number> {
    const row = await this.db.query
      .selectFrom('members')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('organizationId', '=', organizationId)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async deleteForUser(userId: string): Promise<readonly Membership[]> {
    const rows = await this.db.query
      .deleteFrom('members')
      .where('userId', '=', userId)
      .returningAll()
      .execute();
    return rows.map(toMembership);
  }

  async insert(membership: {
    readonly organizationId: string;
    readonly userId: string;
    readonly role: Membership['role'];
  }): Promise<Membership> {
    const row = await this.db.query
      .insertInto('members')
      .values(membership)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toMembership(row);
  }

  async find(organizationId: string, userId: string): Promise<Membership | undefined> {
    const row = await this.db.query
      .selectFrom('members')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row === undefined ? undefined : toMembership(row);
  }

  async listForUser(userId: string): Promise<readonly Membership[]> {
    const rows = await this.db.query
      .selectFrom('members')
      .selectAll()
      .where('userId', '=', userId)
      .orderBy('joinedAt')
      .execute();
    return rows.map(toMembership);
  }
}

export class KyselyAddressesRepository implements AddressesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async list(organizationId: string): Promise<readonly Address[]> {
    const rows = await this.db.query
      .selectFrom('addresses')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .orderBy('isDefault', 'desc')
      .orderBy('createdAt')
      .execute();
    return rows.map(toAddress);
  }

  async insert(address: NewAddress): Promise<Address> {
    const row = await this.db.query
      .insertInto('addresses')
      .values(address)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toAddress(row);
  }

  async update(
    organizationId: string,
    addressId: string,
    changes: AddressChanges,
    now: Date,
  ): Promise<Address | undefined> {
    const row = await this.db.query
      .updateTable('addresses')
      .set({
        ...(changes.label === undefined ? {} : { label: changes.label }),
        ...(changes.regionCode === undefined ? {} : { regionCode: changes.regionCode }),
        ...(changes.city === undefined ? {} : { city: changes.city }),
        ...(changes.addressLine === undefined ? {} : { addressLine: changes.addressLine }),
        ...(changes.contactName === undefined ? {} : { contactName: changes.contactName }),
        ...(changes.phone === undefined ? {} : { phone: changes.phone }),
        ...(changes.isDefault === undefined ? {} : { isDefault: changes.isDefault }),
        updatedAt: now,
      })
      .where('organizationId', '=', organizationId)
      .where('id', '=', addressId)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toAddress(row);
  }

  async delete(organizationId: string, addressId: string): Promise<boolean> {
    const result = await this.db.query
      .deleteFrom('addresses')
      .where('organizationId', '=', organizationId)
      .where('id', '=', addressId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  async clearDefault(organizationId: string): Promise<void> {
    await this.db.query
      .updateTable('addresses')
      .set({ isDefault: false })
      .where('organizationId', '=', organizationId)
      .where('isDefault', '=', true)
      .execute();
  }

  async deleteAll(organizationId: string): Promise<number> {
    const result = await this.db.query
      .deleteFrom('addresses')
      .where('organizationId', '=', organizationId)
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}

function toDocument(row: Selectable<VerificationDocuments>): VerificationDocument {
  return {
    id: row.id,
    organizationId: row.organizationId,
    kind: isDocumentKind(row.kind) ? row.kind : 'other',
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: Number(row.sizeBytes),
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt,
  };
}

export class KyselyDocumentsRepository implements DocumentsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async list(organizationId: string): Promise<readonly VerificationDocument[]> {
    const rows = await this.db.query
      .selectFrom('verificationDocuments')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .orderBy('createdAt')
      .execute();
    return rows.map(toDocument);
  }

  async find(
    organizationId: string,
    documentId: string,
  ): Promise<VerificationDocument | undefined> {
    const row = await this.db.query
      .selectFrom('verificationDocuments')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .where('id', '=', documentId)
      .executeTakeFirst();
    return row === undefined ? undefined : toDocument(row);
  }

  async insert(document: NewDocument): Promise<VerificationDocument | undefined> {
    const row = await this.db.query
      .insertInto('verificationDocuments')
      .values({ ...document, sizeBytes: String(document.sizeBytes) })
      .onConflict((conflict) => conflict.column('storageKey').doNothing())
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toDocument(row);
  }

  async delete(organizationId: string, documentId: string): Promise<void> {
    await this.db.query
      .deleteFrom('verificationDocuments')
      .where('organizationId', '=', organizationId)
      .where('id', '=', documentId)
      .execute();
  }
}
