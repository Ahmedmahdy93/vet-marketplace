import type { Language } from '@vet/i18n';
import type { Money } from '@vet/money';
import type { Invite } from '../domain/invite.js';
import type {
  DeliveryZone,
  MemberRole,
  Seller,
  SellerMembership,
  SellerStatus,
  StatusChange,
  StatusChangeSource,
} from '../domain/seller.js';

export interface NewSeller {
  readonly name: string;
  readonly legalName: string;
  readonly commercialRegisterNumber: string;
  readonly taxNumber: string;
  readonly vatRegisteredFrom: string | null;
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly about: string | null;
  readonly aboutLanguage: Language | null;
  readonly minOrderValue: Money;
  readonly isPlatform: boolean;
}

export interface SellerChanges {
  readonly name?: string | undefined;
  readonly legalName?: string | undefined;
  readonly commercialRegisterNumber?: string | undefined;
  readonly taxNumber?: string | undefined;
  readonly vatRegisteredFrom?: string | null | undefined;
  readonly regionCode?: string | undefined;
  readonly city?: string | undefined;
  readonly addressLine?: string | undefined;
  /** `about` and its language change together. */
  readonly about?: { readonly text: string; readonly language: Language } | null | undefined;
  readonly minOrderValue?: Money | undefined;
}

export interface SellerFilter {
  readonly status?: SellerStatus | undefined;
  /** Matches the store name or the legal name, case-insensitively. */
  readonly q?: string | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface SellersRepository {
  insert(seller: NewSeller): Promise<Seller>;
  findById(id: string): Promise<Seller | undefined>;
  findByIds(ids: readonly string[]): Promise<readonly Seller[]>;
  /** The platform's own store, when staff created it. */
  findPlatform(): Promise<Seller | undefined>;
  /** Staff list: newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: SellerFilter): Promise<readonly Seller[]>;
  /** Applies the changes and bumps `version` when it still equals `expectedVersion`; undefined when it does not. */
  update(
    id: string,
    changes: SellerChanges,
    expectedVersion: number,
    now: Date,
  ): Promise<Seller | undefined>;
  /** Records a change of the team or the zones: `version` grows and numbers the event; locks the row for the transaction. */
  touch(id: string, now: Date): Promise<Seller>;
  /** Moves the status when it still is `from` and the version still is `expectedVersion`; undefined when either changed. */
  setStatus(
    id: string,
    from: SellerStatus,
    to: SellerStatus,
    expectedVersion: number,
    now: Date,
  ): Promise<Seller | undefined>;
  /** Sets the staff score when the version still is `expectedVersion`; undefined when it is not. */
  setScore(
    id: string,
    score: number,
    expectedVersion: number,
    now: Date,
  ): Promise<Seller | undefined>;
}
export const SELLERS_REPOSITORY = Symbol('SellersRepository');

export interface DeliveryZonesRepository {
  /** By governorate code. */
  list(sellerId: string): Promise<readonly DeliveryZone[]>;
  listForSellers(
    sellerIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DeliveryZone[]>>;
  /** The whole list at once: the old rows go, the new ones come. */
  replace(sellerId: string, zones: readonly DeliveryZone[]): Promise<void>;
}
export const DELIVERY_ZONES_REPOSITORY = Symbol('DeliveryZonesRepository');

export interface MembersRepository {
  insert(membership: {
    readonly sellerId: string;
    readonly userId: string;
    readonly role: MemberRole;
  }): Promise<SellerMembership>;
  find(sellerId: string, userId: string): Promise<SellerMembership | undefined>;
  listForUser(userId: string): Promise<readonly SellerMembership[]>;
  /** By when they joined. */
  list(sellerId: string): Promise<readonly SellerMembership[]>;
  countOwners(sellerId: string): Promise<number>;
  /** Undefined when the user is not a member. */
  updateRole(
    sellerId: string,
    userId: string,
    role: MemberRole,
  ): Promise<SellerMembership | undefined>;
  /** False when the user was not a member. */
  delete(sellerId: string, userId: string): Promise<boolean>;
  /** Erasure: the user's memberships go; returns what went. */
  deleteForUser(userId: string): Promise<readonly SellerMembership[]>;
}
export const MEMBERS_REPOSITORY = Symbol('SellerMembersRepository');

export interface NewInvite {
  readonly sellerId: string;
  readonly role: MemberRole;
  readonly codeHash: string;
  readonly createdBy: string;
  readonly expiresAt: Date;
}

export interface InvitesRepository {
  insert(invite: NewInvite): Promise<Invite>;
  /** Not accepted, not revoked and not expired, newest first. */
  listOpen(sellerId: string, now: Date): Promise<readonly Invite[]>;
  countOpen(sellerId: string, now: Date): Promise<number>;
  findByCodeHash(codeHash: string): Promise<Invite | undefined>;
  /** Marks an open invite accepted; undefined when it was no longer open. */
  accept(id: string, userId: string, now: Date): Promise<Invite | undefined>;
  /** False when the invite is not the seller's or is no longer open. */
  revoke(sellerId: string, id: string, now: Date): Promise<boolean>;
}
export const INVITES_REPOSITORY = Symbol('SellerInvitesRepository');

export interface NewStatusChange {
  readonly sellerId: string;
  readonly fromStatus: SellerStatus;
  readonly toStatus: SellerStatus;
  readonly source: StatusChangeSource;
  readonly changedBy: string | null;
  readonly reason: string | null;
}

/** The append-only history of a seller's status. */
export interface StatusChangesRepository {
  insert(change: NewStatusChange): Promise<StatusChange>;
  /** Oldest first. */
  list(sellerId: string): Promise<readonly StatusChange[]>;
  /** The seller's latest status change. */
  latest(sellerId: string): Promise<StatusChange | undefined>;
}
export const STATUS_CHANGES_REPOSITORY = Symbol('SellerStatusChangesRepository');

/** The copy of each seller's settlement standing from Commission's events, kept by the sequence rule. */
export interface SettlementStandingsRepository {
  /**
   * Keeps the standing when `sequence` is newer than the one held and answers the overdue count
   * held before (0 for a seller seen the first time); undefined for an older or equal sequence,
   * which changes nothing. The row stays locked for the rest of the transaction.
   */
  save(sellerId: string, overdueCount: number, sequence: number): Promise<number | undefined>;
}
export const SETTLEMENT_STANDINGS_REPOSITORY = Symbol('SellerSettlementStandingsRepository');

/** Identity's directory, behind a port: display names for the team list, never contact data. */
export interface MemberDirectory {
  namesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string | null>>;
}
export const MEMBER_DIRECTORY = Symbol('SellerMemberDirectory');

/** Platform's governorates, behind a port. */
export interface RegionCheck {
  isActive(code: string): Promise<boolean>;
}
export const REGION_CHECK = Symbol('SellerRegionCheck');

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
export const EVENT_PUBLISHER = Symbol('SellerEventPublisher');
