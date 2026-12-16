/**
 * Pure helpers for staff's buyer screens: organizations found by part of the name or the whole tax
 * number, by type, verification and standing; one organization with its members, addresses and
 * history; blocking and unblocking it; and a person's account, suspended or reinstated. Nothing
 * here touches Next.js, so the unit tests cover it.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';

export type BuyerPage = components['schemas']['AdminOrganizationPage'];
export type BuyerSummary = BuyerPage['organizations'][number];
export type Buyer = components['schemas']['AdminOrganization'];
export type Account = components['schemas']['AdminUser'];

export const buyersPath = (): string => adminPath('/organizations');

export const buyerPath = (organizationId: string): string =>
  adminPath(`/organizations/${organizationId}`);

/** A person's account, for staff: name, standing and history, never contact data. */
export const accountPath = (userId: string): string => adminPath(`/users/${userId}`);

export const BUYER_TYPES = ['clinic', 'pet_shop', 'farm', 'consumer'] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

export const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** A blocked organization's members still read, pay and open claims, but cannot order. */
export const BUYER_STATUSES = ['active', 'blocked'] as const;
export type BuyerStatus = (typeof BUYER_STATUSES)[number];

const includes = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

/** The longest search the API takes. */
export const MAX_BUYER_SEARCH_LENGTH = 80;

export interface BuyerFilter {
  /** Part of the name, or the whole tax number. */
  readonly q?: string;
  readonly buyerType?: BuyerType;
  readonly verificationStatus?: VerificationStatus;
  readonly status?: BuyerStatus;
  readonly cursor?: string;
}

export function buyerFilterFrom(query: Query): BuyerFilter {
  const q = first(query, 'q').slice(0, MAX_BUYER_SEARCH_LENGTH).trim();
  const buyerType = first(query, 'buyerType');
  const verificationStatus = first(query, 'verificationStatus');
  const status = first(query, 'status');
  const cursor = first(query, 'cursor');
  return {
    ...(q !== '' && { q }),
    ...(includes(BUYER_TYPES, buyerType) && { buyerType }),
    ...(includes(VERIFICATION_STATUSES, verificationStatus) && { verificationStatus }),
    ...(includes(BUYER_STATUSES, status) && { status }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

/** The query the API takes, and the list's own: only what is set. */
export function buyerQuery(filter: BuyerFilter): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'string' && value !== '') query[key] = value;
  }
  return query;
}

export function buyersHref(filter: BuyerFilter, cursor?: string): string {
  const params = new URLSearchParams(
    buyerQuery({ ...filter, ...(cursor !== undefined && { cursor }) }),
  );
  const query = params.toString();
  return query === '' ? buyersPath() : `${buyersPath()}?${query}`;
}

/** The longest reason the API keeps for a block or a suspension. */
export const MAX_STANDING_REASON_LENGTH = 500;

/** Blocking or suspending: the reason is required (the API names an empty one). */
export const blockBody = (
  version: number,
  reason: string,
): { version: number; reason: string } => ({
  version,
  reason: reason.trim(),
});

/** Unblocking or reinstating: the reason is optional and stays out when empty. */
export function liftBody(version: number, reason: string): { version: number; reason?: string } {
  const trimmed = reason.trim();
  return { version, ...(trimmed !== '' && { reason: trimmed }) };
}
