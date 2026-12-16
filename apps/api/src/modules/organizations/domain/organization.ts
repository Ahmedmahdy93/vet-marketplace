/**
 * Buyer organizations (see "Core tables" in the architecture doc). Every buyer orders as one,
 * even a pet owner, so checkout has one model; only consumers have no tax registration.
 */
export const BUYER_TYPES = ['clinic', 'pet_shop', 'farm', 'consumer'] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

export const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** What staff may decide about a pending verification. */
export const VERIFICATION_DECISIONS = ['verified', 'rejected'] as const;
export type VerificationDecision = (typeof VERIFICATION_DECISIONS)[number];

/** Who made a verification step: the buyer asks, staff decide. */
export const VERIFICATION_SOURCES = ['buyer', 'staff'] as const;
export type VerificationSource = (typeof VERIFICATION_SOURCES)[number];

/** A buyer may ask for verification when nothing is pending and it is not verified yet. */
export function canSubmitVerification(status: VerificationStatus): boolean {
  return status === 'unverified' || status === 'rejected';
}

/** What a consumer's organization is called once the person is erased (architecture doc, "Data protection"). */
export const ERASED_ORGANIZATION_NAME = '[erased]';

export const MEMBER_ROLES = ['owner', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export function isBuyerType(value: string): value is BuyerType {
  return (BUYER_TYPES as readonly string[]).includes(value);
}

export function isVerificationStatus(value: string): value is VerificationStatus {
  return (VERIFICATION_STATUSES as readonly string[]).includes(value);
}

export function isMemberRole(value: string): value is MemberRole {
  return (MEMBER_ROLES as readonly string[]).includes(value);
}

export function isVerificationSource(value: string): value is VerificationSource {
  return (VERIFICATION_SOURCES as readonly string[]).includes(value);
}

/** One step of a buyer's verification; the rows are append-only. */
export interface VerificationChange {
  readonly id: string;
  readonly organizationId: string;
  readonly fromStatus: VerificationStatus;
  readonly toStatus: VerificationStatus;
  readonly source: VerificationSource;
  /** The owner who asked, or the staff member who decided. */
  readonly changedBy: string;
  /** Staff's reason for a rejection, shown to the buyer. */
  readonly reason: string | null;
  readonly createdAt: Date;
}

/** A blocked organization cannot check out or ask for quotes; staff block and unblock it. */
export const ORGANIZATION_STATUSES = ['active', 'blocked'] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export function isOrganizationStatus(value: string): value is OrganizationStatus {
  return (ORGANIZATION_STATUSES as readonly string[]).includes(value);
}

/** One staff step blocking or unblocking an organization; the rows are append-only. */
export interface OrganizationStatusChange {
  readonly id: string;
  readonly organizationId: string;
  readonly fromStatus: OrganizationStatus;
  readonly toStatus: OrganizationStatus;
  /** Required to block: the members read it. Optional to unblock, for staff. */
  readonly reason: string | null;
  /** The staff member. */
  readonly changedBy: string;
  readonly createdAt: Date;
}

export interface Organization {
  readonly id: string;
  readonly name: string;
  readonly buyerType: BuyerType;
  /** Nine digits, or null. */
  readonly taxNumber: string | null;
  readonly verificationStatus: VerificationStatus;
  readonly status: OrganizationStatus;
  /** The reason of the block in force, which the members read; null while active. */
  readonly blockedReason: string | null;
  /** The optimistic lock: a write names the version it read. */
  readonly version: number;
  readonly createdAt: Date;
}

export interface Membership {
  readonly organizationId: string;
  readonly userId: string;
  readonly role: MemberRole;
  readonly joinedAt: Date;
}

export interface Address {
  readonly id: string;
  readonly organizationId: string;
  readonly label: string | null;
  /** A governorate code from Platform, such as EG-C. */
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly contactName: string;
  /** E.164. */
  readonly phone: string;
  readonly isDefault: boolean;
  readonly createdAt: Date;
}

/** Egyptian tax registration numbers are nine digits, often written 123-456-789. */
export function normalizeTaxNumber(raw: string): string | undefined {
  const digits = raw.replace(/[\s-]/g, '');
  return /^[0-9]{9}$/.test(digits) ? digits : undefined;
}
