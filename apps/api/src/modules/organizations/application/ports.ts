import type { FeatureSwitchKey } from '../../platform/index.js';
import type { Invite } from '../domain/invite.js';
import type {
  Address,
  BuyerType,
  MemberRole,
  Membership,
  Organization,
  OrganizationStatus,
  OrganizationStatusChange,
  VerificationChange,
  VerificationSource,
  VerificationStatus,
} from '../domain/organization.js';
import type { DocumentKind, VerificationDocument } from '../domain/verification-document.js';

export interface NewOrganization {
  readonly name: string;
  readonly buyerType: BuyerType;
  readonly taxNumber: string | null;
}

export interface OrganizationChanges {
  readonly name?: string | undefined;
  readonly taxNumber?: string | null | undefined;
}

export interface OrganizationsRepository {
  insert(organization: NewOrganization): Promise<Organization>;
  findById(id: string): Promise<Organization | undefined>;
  findByIds(ids: readonly string[]): Promise<readonly Organization[]>;
  /** Applies the changes and bumps `version` when it still equals `expectedVersion`; undefined when it does not. */
  update(
    id: string,
    changes: OrganizationChanges,
    expectedVersion: number,
    now: Date,
  ): Promise<Organization | undefined>;
  /** Erasure of a consumer: the name, which is the person's, becomes a placeholder; `version` grows. */
  anonymize(id: string, now: Date): Promise<void>;
  /** Records a change of the members: `version` grows and numbers the event; locks the row for the transaction. */
  touch(id: string, now: Date): Promise<Organization>;
  /** Moves the verification status when it still is `from`; undefined when it is not. `version` grows. */
  setVerificationStatus(
    id: string,
    from: VerificationStatus,
    to: VerificationStatus,
    now: Date,
  ): Promise<Organization | undefined>;
  /** The staff queue: buyers awaiting a decision, oldest request first. */
  listPendingVerification(limit: number): Promise<readonly PendingVerification[]>;
  /**
   * Moves the status from `from` to `to` with the block's reason (null when unblocking), bumping
   * `version`, while the organization is still at `from` and `expectedVersion`; undefined when not.
   */
  setStatus(
    id: string,
    change: {
      readonly from: OrganizationStatus;
      readonly to: OrganizationStatus;
      readonly blockedReason: string | null;
    },
    expectedVersion: number,
    now: Date,
  ): Promise<Organization | undefined>;
  /** Staff's list, newest first: one more than `limit` when there is a next page. */
  listForStaff(filter: StaffOrganizationFilter): Promise<readonly StaffOrganizationRow[]>;
}

export interface StaffOrganizationFilter {
  /** Part of the name, or the whole tax number. */
  readonly q?: string | undefined;
  readonly buyerType?: BuyerType | undefined;
  readonly verificationStatus?: VerificationStatus | undefined;
  readonly status?: OrganizationStatus | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface StaffOrganizationRow {
  readonly organization: Organization;
  readonly memberCount: number;
}

export interface PendingVerification {
  readonly organization: Organization;
  /** When the buyer asked. */
  readonly submittedAt: Date;
  readonly documentCount: number;
}
export const ORGANIZATIONS_REPOSITORY = Symbol('OrganizationsRepository');

export interface MembersRepository {
  insert(membership: {
    readonly organizationId: string;
    readonly userId: string;
    readonly role: MemberRole;
  }): Promise<Membership>;
  find(organizationId: string, userId: string): Promise<Membership | undefined>;
  listForUser(userId: string): Promise<readonly Membership[]>;
  /** By when they joined. */
  list(organizationId: string): Promise<readonly Membership[]>;
  count(organizationId: string): Promise<number>;
  countOwners(organizationId: string): Promise<number>;
  /** Undefined when the user is not a member. */
  updateRole(
    organizationId: string,
    userId: string,
    role: MemberRole,
  ): Promise<Membership | undefined>;
  /** False when the user was not a member. */
  delete(organizationId: string, userId: string): Promise<boolean>;
  /** Erasure: the user's memberships go; returns what went. */
  deleteForUser(userId: string): Promise<readonly Membership[]>;
}
export const MEMBERS_REPOSITORY = Symbol('MembersRepository');

export interface NewInvite {
  readonly organizationId: string;
  readonly role: MemberRole;
  readonly codeHash: string;
  readonly createdBy: string;
  readonly expiresAt: Date;
}

export interface InvitesRepository {
  insert(invite: NewInvite): Promise<Invite>;
  /** Not accepted, not revoked and not expired, newest first. */
  listOpen(organizationId: string, now: Date): Promise<readonly Invite[]>;
  countOpen(organizationId: string, now: Date): Promise<number>;
  findByCodeHash(codeHash: string): Promise<Invite | undefined>;
  /** Marks an open invite accepted; undefined when it was no longer open. */
  accept(id: string, userId: string, now: Date): Promise<Invite | undefined>;
  /** False when the invite is not the organization's or is no longer open. */
  revoke(organizationId: string, id: string, now: Date): Promise<boolean>;
}
export const INVITES_REPOSITORY = Symbol('InvitesRepository');

/** Identity's directory, behind a port: display names for member lists, never contact data. */
export interface MemberDirectory {
  namesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string | null>>;
  /** For staff: the display name and whether the account may sign in. */
  accountsOf(
    userIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, { readonly name: string | null; readonly status: 'active' | 'suspended' }>
  >;
}
export const MEMBER_DIRECTORY = Symbol('MemberDirectory');

export interface NewAddress {
  readonly organizationId: string;
  readonly label: string | null;
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly contactName: string;
  readonly phone: string;
  readonly isDefault: boolean;
}

export interface AddressChanges {
  readonly label?: string | null | undefined;
  readonly regionCode?: string | undefined;
  readonly city?: string | undefined;
  readonly addressLine?: string | undefined;
  readonly contactName?: string | undefined;
  readonly phone?: string | undefined;
  readonly isDefault?: boolean | undefined;
}

export interface AddressesRepository {
  list(organizationId: string): Promise<readonly Address[]>;
  insert(address: NewAddress): Promise<Address>;
  /** Undefined when the address is not the organization's. */
  update(
    organizationId: string,
    addressId: string,
    changes: AddressChanges,
    now: Date,
  ): Promise<Address | undefined>;
  /** False when the address is not the organization's. */
  delete(organizationId: string, addressId: string): Promise<boolean>;
  clearDefault(organizationId: string): Promise<void>;
  /** Erasure of a consumer: every address goes; returns how many. */
  deleteAll(organizationId: string): Promise<number>;
}
export const ADDRESSES_REPOSITORY = Symbol('AddressesRepository');

/** Platform's governorates, behind a port. */
export interface RegionCheck {
  isActive(code: string): Promise<boolean>;
}
export const REGION_CHECK = Symbol('RegionCheck');

/** The module's outbox, behind a port. */
export interface EventPublisher {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly sequenceNumber: number;
    readonly payload: Record<string, unknown>;
  }): Promise<string>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

export interface NewDocument {
  readonly organizationId: string;
  readonly kind: DocumentKind;
  readonly storageKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly uploadedBy: string;
}

export interface DocumentsRepository {
  list(organizationId: string): Promise<readonly VerificationDocument[]>;
  count(organizationId: string): Promise<number>;
  find(organizationId: string, documentId: string): Promise<VerificationDocument | undefined>;
  /** Undefined when the key is already attached. */
  insert(document: NewDocument): Promise<VerificationDocument | undefined>;
  delete(organizationId: string, documentId: string): Promise<void>;
}
export const DOCUMENTS_REPOSITORY = Symbol('DocumentsRepository');

/** The uploads bucket (shared/storage), behind a port. */
export interface DocumentStorage {
  head(
    key: string,
  ): Promise<{ readonly contentType: string | undefined; readonly sizeBytes: number } | undefined>;
  delete(key: string): Promise<void>;
  signedDownloadUrl(key: string): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}
export const DOCUMENT_STORAGE = Symbol('DocumentStorage');

export interface NewVerificationChange {
  readonly organizationId: string;
  readonly fromStatus: VerificationStatus;
  readonly toStatus: VerificationStatus;
  readonly source: VerificationSource;
  readonly changedBy: string;
  readonly reason: string | null;
}

/** The append-only history of a buyer's verification. */
export interface VerificationChangesRepository {
  insert(change: NewVerificationChange): Promise<VerificationChange>;
  /** Oldest first. */
  list(organizationId: string): Promise<readonly VerificationChange[]>;
}
export const VERIFICATION_CHANGES_REPOSITORY = Symbol('VerificationChangesRepository');

/** Platform's feature switches, behind a port. */
export interface FeatureCheck {
  /** Throws `platform.feature_disabled` when the switch is off. */
  assertEnabled(key: FeatureSwitchKey): Promise<void>;
}
export const FEATURE_CHECK = Symbol('FeatureCheck');

export interface NewOrganizationStatusChange {
  readonly organizationId: string;
  readonly fromStatus: OrganizationStatus;
  readonly toStatus: OrganizationStatus;
  readonly reason: string | null;
  readonly changedBy: string;
}

/** Staff blocking and unblocking organizations; the rows are append-only. */
export interface StatusChangesRepository {
  insert(change: NewOrganizationStatusChange): Promise<OrganizationStatusChange>;
  /** Oldest first. */
  list(organizationId: string): Promise<readonly OrganizationStatusChange[]>;
}
export const STATUS_CHANGES_REPOSITORY = Symbol('StatusChangesRepository');
