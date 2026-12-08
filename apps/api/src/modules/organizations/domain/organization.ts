/**
 * Buyer organizations (see "Core tables" in the architecture doc). Every buyer orders as one,
 * even a pet owner, so checkout has one model; only consumers have no tax registration.
 */
export const BUYER_TYPES = ['clinic', 'pet_shop', 'farm', 'consumer'] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

export const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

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

export interface Organization {
  readonly id: string;
  readonly name: string;
  readonly buyerType: BuyerType;
  /** Nine digits, or null. */
  readonly taxNumber: string | null;
  readonly verificationStatus: VerificationStatus;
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
