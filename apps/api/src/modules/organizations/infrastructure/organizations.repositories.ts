import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { Invite } from '../domain/invite.js';
import {
  type Address,
  ERASED_ORGANIZATION_NAME,
  isBuyerType,
  isMemberRole,
  isOrganizationStatus,
  isVerificationSource,
  isVerificationStatus,
  type Membership,
  type Organization,
  type OrganizationStatus,
  type OrganizationStatusChange,
  type VerificationChange,
  type VerificationStatus,
} from '../domain/organization.js';
import { isDocumentKind, type VerificationDocument } from '../domain/verification-document.js';
import type {
  AddressChanges,
  AddressesRepository,
  DocumentsRepository,
  InvitesRepository,
  MembersRepository,
  NewAddress,
  NewDocument,
  NewInvite,
  NewOrganization,
  NewOrganizationStatusChange,
  NewVerificationChange,
  OrganizationChanges,
  OrganizationsRepository,
  PendingVerification,
  StaffOrganizationFilter,
  StaffOrganizationRow,
  StatusChangesRepository,
  VerificationChangesRepository,
} from '../application/ports.js';
import type {
  Addresses,
  DB,
  Invites,
  Members,
  Organizations,
  StatusChanges,
  VerificationChanges,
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
    status: isOrganizationStatus(row.status) ? row.status : 'active',
    blockedReason: row.blockedReason,
    version: Number(row.version),
    createdAt: row.createdAt,
  };
}

function toStatusChange(row: Selectable<StatusChanges>): OrganizationStatusChange {
  return {
    id: row.id,
    organizationId: row.organizationId,
    fromStatus: isOrganizationStatus(row.fromStatus) ? row.fromStatus : 'active',
    toStatus: isOrganizationStatus(row.toStatus) ? row.toStatus : 'active',
    reason: row.reason,
    changedBy: row.changedBy,
    createdAt: row.createdAt,
  };
}

/** A LIKE pattern matching the text anywhere, with the pattern characters escaped. */
function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function toVerificationChange(row: Selectable<VerificationChanges>): VerificationChange {
  return {
    id: row.id,
    organizationId: row.organizationId,
    fromStatus: isVerificationStatus(row.fromStatus) ? row.fromStatus : 'unverified',
    toStatus: isVerificationStatus(row.toStatus) ? row.toStatus : 'unverified',
    source: isVerificationSource(row.source) ? row.source : 'staff',
    changedBy: row.changedBy,
    reason: row.reason,
    createdAt: row.createdAt,
  };
}

function toInvite(row: Selectable<Invites>): Invite {
  return {
    id: row.id,
    organizationId: row.organizationId,
    role: isMemberRole(row.role) ? row.role : 'member',
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    acceptedBy: row.acceptedBy,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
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

  async touch(id: string, now: Date): Promise<Organization> {
    const row = await this.db.query
      .updateTable('organizations')
      .set({ version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toOrganization(row);
  }

  async setVerificationStatus(
    id: string,
    from: VerificationStatus,
    to: VerificationStatus,
    now: Date,
  ): Promise<Organization | undefined> {
    const row = await this.db.query
      .updateTable('organizations')
      .set({ verificationStatus: to, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .where('verificationStatus', '=', from)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toOrganization(row);
  }

  async listPendingVerification(limit: number): Promise<readonly PendingVerification[]> {
    const rows = await this.db.query
      .selectFrom('organizations')
      .innerJoin(
        (eb) =>
          eb
            .selectFrom('verificationChanges')
            .select(['organizationId', eb.fn.max('createdAt').as('submittedAt')])
            .where('toStatus', '=', 'pending')
            .groupBy('organizationId')
            .as('requests'),
        (join) => join.onRef('requests.organizationId', '=', 'organizations.id'),
      )
      .leftJoin(
        (eb) =>
          eb
            .selectFrom('verificationDocuments')
            .select(['organizationId', eb.fn.countAll<string>().as('documentCount')])
            .groupBy('organizationId')
            .as('documents'),
        (join) => join.onRef('documents.organizationId', '=', 'organizations.id'),
      )
      .selectAll('organizations')
      .select(['requests.submittedAt', 'documents.documentCount'])
      .where('organizations.verificationStatus', '=', 'pending')
      .orderBy('requests.submittedAt')
      .limit(limit)
      .execute();
    return rows.map((row) => ({
      organization: toOrganization(row),
      submittedAt: row.submittedAt,
      documentCount: Number(row.documentCount ?? 0),
    }));
  }

  async setStatus(
    id: string,
    change: {
      readonly from: OrganizationStatus;
      readonly to: OrganizationStatus;
      readonly blockedReason: string | null;
    },
    expectedVersion: number,
    now: Date,
  ): Promise<Organization | undefined> {
    const row = await this.db.query
      .updateTable('organizations')
      .set({
        status: change.to,
        blockedReason: change.blockedReason,
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('id', '=', id)
      .where('status', '=', change.from)
      .where('version', '=', String(expectedVersion))
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toOrganization(row);
  }

  async listForStaff(filter: StaffOrganizationFilter): Promise<readonly StaffOrganizationRow[]> {
    let query = this.db.query
      .selectFrom('organizations')
      .selectAll('organizations')
      .select((eb) =>
        eb
          .selectFrom('members')
          .select(eb.fn.countAll<string>().as('count'))
          .whereRef('members.organizationId', '=', 'organizations.id')
          .as('memberCount'),
      )
      .orderBy('organizations.id', 'desc')
      .limit(filter.limit + 1);
    if (filter.buyerType !== undefined) query = query.where('buyerType', '=', filter.buyerType);
    if (filter.verificationStatus !== undefined) {
      query = query.where('verificationStatus', '=', filter.verificationStatus);
    }
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('organizations.id', '<', filter.cursor);
    const q = filter.q?.trim() ?? '';
    if (q !== '') {
      const digits = q.replace(/[\s-]/g, '');
      query = query.where((eb) =>
        /^[0-9]{9}$/.test(digits)
          ? eb.or([eb('name', 'ilike', containsPattern(q)), eb('taxNumber', '=', digits)])
          : eb('name', 'ilike', containsPattern(q)),
      );
    }
    const rows = await query.execute();
    return rows.map((row) => ({
      organization: toOrganization(row),
      memberCount: Number(row.memberCount ?? 0),
    }));
  }
}

export class KyselyStatusChangesRepository implements StatusChangesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(change: NewOrganizationStatusChange): Promise<OrganizationStatusChange> {
    const row = await this.db.query
      .insertInto('statusChanges')
      .values(change)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStatusChange(row);
  }

  async list(organizationId: string): Promise<readonly OrganizationStatusChange[]> {
    const rows = await this.db.query
      .selectFrom('statusChanges')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    return rows.map(toStatusChange);
  }
}

export class KyselyVerificationChangesRepository implements VerificationChangesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(change: NewVerificationChange): Promise<VerificationChange> {
    const row = await this.db.query
      .insertInto('verificationChanges')
      .values(change)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toVerificationChange(row);
  }

  async list(organizationId: string): Promise<readonly VerificationChange[]> {
    const rows = await this.db.query
      .selectFrom('verificationChanges')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .orderBy('createdAt')
      .execute();
    return rows.map(toVerificationChange);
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

  async list(organizationId: string): Promise<readonly Membership[]> {
    const rows = await this.db.query
      .selectFrom('members')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .orderBy('joinedAt')
      .execute();
    return rows.map(toMembership);
  }

  async countOwners(organizationId: string): Promise<number> {
    const row = await this.db.query
      .selectFrom('members')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('organizationId', '=', organizationId)
      .where('role', '=', 'owner')
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async updateRole(
    organizationId: string,
    userId: string,
    role: Membership['role'],
  ): Promise<Membership | undefined> {
    const row = await this.db.query
      .updateTable('members')
      .set({ role })
      .where('organizationId', '=', organizationId)
      .where('userId', '=', userId)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toMembership(row);
  }

  async delete(organizationId: string, userId: string): Promise<boolean> {
    const row = await this.db.query
      .deleteFrom('members')
      .where('organizationId', '=', organizationId)
      .where('userId', '=', userId)
      .returning('userId')
      .executeTakeFirst();
    return row !== undefined;
  }
}

export class KyselyInvitesRepository implements InvitesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(invite: NewInvite): Promise<Invite> {
    const row = await this.db.query
      .insertInto('invites')
      .values(invite)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toInvite(row);
  }

  async listOpen(organizationId: string, now: Date): Promise<readonly Invite[]> {
    const rows = await this.db.query
      .selectFrom('invites')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', now)
      .orderBy('createdAt', 'desc')
      .execute();
    return rows.map(toInvite);
  }

  async countOpen(organizationId: string, now: Date): Promise<number> {
    const row = await this.db.query
      .selectFrom('invites')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('organizationId', '=', organizationId)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', now)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async findByCodeHash(codeHash: string): Promise<Invite | undefined> {
    const row = await this.db.query
      .selectFrom('invites')
      .selectAll()
      .where('codeHash', '=', codeHash)
      .executeTakeFirst();
    return row === undefined ? undefined : toInvite(row);
  }

  async accept(id: string, userId: string, now: Date): Promise<Invite | undefined> {
    const row = await this.db.query
      .updateTable('invites')
      .set({ acceptedBy: userId, acceptedAt: now })
      .where('id', '=', id)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', now)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toInvite(row);
  }

  async revoke(organizationId: string, id: string, now: Date): Promise<boolean> {
    const row = await this.db.query
      .updateTable('invites')
      .set({ revokedAt: now })
      .where('id', '=', id)
      .where('organizationId', '=', organizationId)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .returning('id')
      .executeTakeFirst();
    return row !== undefined;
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

  async count(organizationId: string): Promise<number> {
    const row = await this.db.query
      .selectFrom('verificationDocuments')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('organizationId', '=', organizationId)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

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
