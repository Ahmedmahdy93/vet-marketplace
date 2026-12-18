/**
 * Pure helpers for defect claims: a buyer reports defective or expired packs of a delivered
 * order's line with photos, the store that sold them answers (a refund, a replacement or a
 * refusal), and the buyer may dispute the answer for staff to decide. Paths, statuses, filters and
 * the bodies of the forms. Nothing here touches Next.js, so the unit tests cover it.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';
import { orderPath, quantityFrom } from '@/lib/orders/forms';
import { organizationPath } from '@/lib/organizations/forms';
import { SELLER_AREA_SECTIONS, sellerAreaPath } from '@/lib/seller/forms';

export type Claim = components['schemas']['Claim'];
export type ClaimDetail = components['schemas']['ClaimDetail'];
export type ClaimPhoto = components['schemas']['ClaimPhoto'];
export type ClaimStep = components['schemas']['ClaimStep'];
export type ClaimAnswer = components['schemas']['ClaimAnswer'];
export type ClaimDecision = components['schemas']['ClaimDecision'];

// Paths

export const claimsPath = (organizationId: string): string =>
  organizationPath(organizationId, '/claims');

export const claimPath = (organizationId: string, claimId: string): string =>
  organizationPath(organizationId, `/claims/${claimId}`);

/** The form that opens a claim on one line of a delivered order. */
export const newClaimPath = (organizationId: string, orderId: string): string =>
  `${orderPath(organizationId, orderId)}/claims/new`;

export const newClaimHref = (organizationId: string, orderId: string, lineId: string): string =>
  `${newClaimPath(organizationId, orderId)}?${new URLSearchParams({ lineId }).toString()}`;

/** Opens a claim's photo for the buyer's members: a route that answers with a short-lived link. */
export const buyerClaimPhotoPath = (
  organizationId: string,
  claimId: string,
  photoId: string,
): string => `${claimPath(organizationId, claimId)}/photos/${photoId}`;

export const myClaimsPath = (sellerId: string): string =>
  sellerAreaPath(sellerId, SELLER_AREA_SECTIONS.claims);

export const myClaimPath = (sellerId: string, claimId: string): string =>
  sellerAreaPath(sellerId, `/claims/${claimId}`);

export const myClaimPhotoPath = (sellerId: string, claimId: string, photoId: string): string =>
  `${myClaimPath(sellerId, claimId)}/photos/${photoId}`;

/** The claims desk: every claim, for staff. */
export const deskClaimsPath = (): string => adminPath('/claims');

export const deskClaimPath = (claimId: string): string => adminPath(`/claims/${claimId}`);

export const deskClaimPhotoPath = (claimId: string, photoId: string): string =>
  `${deskClaimPath(claimId)}/photos/${photoId}`;

// Statuses and kinds

export const CLAIM_STATUSES = ['open', 'resolved', 'disputed', 'closed', 'withdrawn'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const isClaimStatus = (value: unknown): value is ClaimStatus =>
  typeof value === 'string' && (CLAIM_STATUSES as readonly string[]).includes(value);

type BadgeVariant = 'neutral' | 'success' | 'warning' | 'destructive' | 'outline';

/**
 * Waiting on the store or on staff is a warning; an answer the buyer may still dispute an
 * outline; a claim that ended, whatever the answer, neutral.
 */
export const BADGE_OF_CLAIM_STATUS = {
  open: 'warning',
  resolved: 'outline',
  disputed: 'warning',
  closed: 'neutral',
  withdrawn: 'neutral',
} as const satisfies Record<ClaimStatus, BadgeVariant>;

export const CLAIM_KINDS = ['defective', 'expired'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

export const isClaimKind = (value: unknown): value is ClaimKind =>
  typeof value === 'string' && (CLAIM_KINDS as readonly string[]).includes(value);

export const RESOLUTIONS = ['refund', 'replace', 'rejected'] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const isResolution = (value: unknown): value is Resolution =>
  typeof value === 'string' && (RESOLUTIONS as readonly string[]).includes(value);

/** A claim's order lines can be claimed on while the order is delivered: closing ends the window. */
export const CLAIMABLE_ORDER_STATUS = 'delivered';

// Lists

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const href = (path: string, entries: Record<string, string | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

export interface ClaimFilter {
  readonly status?: ClaimStatus;
  /** The buyer's claims on one order. */
  readonly orderId?: string;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

export function claimFilterFrom(query: Query): ClaimFilter {
  const status = first(query, 'status');
  const orderId = first(query, 'orderId');
  const cursor = first(query, 'cursor');
  return {
    ...(isClaimStatus(status) && { status }),
    ...(UUID.test(orderId) && { orderId: orderId.toLowerCase() }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

export const claimsHref = (organizationId: string, filter: ClaimFilter, cursor?: string): string =>
  href(claimsPath(organizationId), { status: filter.status, orderId: filter.orderId, cursor });

export const myClaimsHref = (sellerId: string, filter: ClaimFilter, cursor?: string): string =>
  href(myClaimsPath(sellerId), { status: filter.status, cursor });

/** The claims desk's filters: by status, store and organization, and the claims left unanswered. */
export interface DeskClaimFilter {
  readonly status?: ClaimStatus;
  /** Open claims past the store's time to answer. */
  readonly unanswered?: 'true';
  readonly sellerId?: string;
  readonly organizationId?: string;
  readonly cursor?: string;
}

export function deskClaimFilterFrom(query: Query): DeskClaimFilter {
  const status = first(query, 'status');
  const sellerId = first(query, 'sellerId');
  const organizationId = first(query, 'organizationId');
  const cursor = first(query, 'cursor');
  return {
    ...(isClaimStatus(status) && { status }),
    ...(first(query, 'unanswered') === 'true' && { unanswered: 'true' as const }),
    ...(UUID.test(sellerId) && { sellerId: sellerId.toLowerCase() }),
    ...(UUID.test(organizationId) && { organizationId: organizationId.toLowerCase() }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

export const deskClaimsHref = (filter: DeskClaimFilter, cursor?: string): string =>
  href(deskClaimsPath(), { ...filter, cursor });

/** The query the API takes for a list: only what is set. */
export function claimQuery(filter: ClaimFilter | DeskClaimFilter): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'string' && value !== '') query[key] = value;
  }
  return query;
}

/** The line a new claim is about, from `?lineId=`. */
export const lineIdFrom = (query: Query): string | undefined => {
  const lineId = first(query, 'lineId');
  return UUID.test(lineId) ? lineId.toLowerCase() : undefined;
};

// Opening

export const MAX_CLAIM_PHOTOS = 5;
export const MAX_CLAIM_PHOTO_BYTES = 10 * 1_048_576;
export const CLAIM_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_CLAIM_DESCRIPTION_LENGTH = 2000;
export const MAX_DISPUTE_REASON_LENGTH = 1000;
export const MAX_ANSWER_NOTE_LENGTH = 1000;

export interface OpenClaimValues {
  kind: string;
  quantity: string;
  description: string;
}

/**
 * A claim's body from its form: the kind ticked, the packs, the buyer's words and the keys of the
 * photos already in the bucket. Wrong values go as typed (packs that are not a whole number as 0),
 * so the API names the field.
 */
export function openClaimBody(
  orderLineId: string,
  values: Partial<OpenClaimValues>,
  photos: readonly string[],
): {
  orderLineId: string;
  kind: ClaimKind;
  quantity: number;
  description: string;
  photos: string[];
} {
  return {
    orderLineId,
    kind: isClaimKind(values.kind) ? values.kind : 'defective',
    quantity: quantityFrom(values.quantity ?? null),
    description: values.description?.trim() ?? '',
    photos: [...new Set(photos)],
  };
}

/** The API names photos by position (`/photos/2`); the form has one field for them all. */
export function openClaimFieldNames(photos: readonly string[]): Record<string, string> {
  const names: Record<string, string> = {};
  photos.forEach((_key, at) => {
    names[`photos.${String(at)}`] = 'photos';
  });
  return names;
}

/**
 * Whether a claim has ended for the API. An answer whose dispute time passed reads `closed` at
 * once, but the claim is recorded closed (`closedAt`) only when the closing job comes by, within
 * 15 minutes; until then the API still counts it in progress.
 */
const isOver = (claim: Pick<Claim, 'status' | 'closedAt'>): boolean =>
  claim.status === 'withdrawn' || (claim.status === 'closed' && claim.closedAt !== null);

/**
 * The packs of a line that a new claim may still name: those bought, less those of claims still
 * in progress or closed with something given (a withdrawn claim and a refusal that stood free them).
 * The API decides; the form only suggests the most.
 */
export function claimablePacks(
  bought: number,
  claims: readonly Pick<Claim, 'orderLineId' | 'quantity' | 'status' | 'resolution' | 'closedAt'>[],
  orderLineId: string,
): number {
  const taken = claims
    .filter((claim) => claim.orderLineId === orderLineId)
    .filter(
      (claim) =>
        claim.status !== 'withdrawn' && !(isOver(claim) && claim.resolution === 'rejected'),
    )
    .reduce((sum, claim) => sum + claim.quantity, 0);
  return Math.max(bought - taken, 0);
}

/** Whether a line has a claim still in progress (the API takes one at a time), so a new one waits. */
export const claimInProgress = (
  claims: readonly Pick<Claim, 'orderLineId' | 'status' | 'closedAt'>[],
  orderLineId: string,
): boolean => claims.some((claim) => claim.orderLineId === orderLineId && !isOver(claim));

// Disputing, answering

/** The buyer's dispute: why, for the store and staff to read. */
export const disputeBody = (
  version: number,
  reason: string,
): { version: number; reason: string } => ({
  version,
  reason: reason.trim(),
});

export interface AnswerValues {
  resolution: string;
  refundAmount: string;
  note: string;
}

/**
 * Staff's decision from its form, or undefined without a resolution (a form sent by hand). It is
 * final and always carries its note, even empty, so the API asks for one.
 */
export function decisionBody(
  values: Partial<AnswerValues>,
  version: number,
): ClaimDecision | undefined {
  const resolution = values.resolution;
  if (!isResolution(resolution)) return undefined;
  const note = values.note?.trim() ?? '';
  return resolution === 'refund'
    ? { version, resolution, refundAmount: values.refundAmount?.trim() ?? '', note }
    : { version, resolution, note };
}

/**
 * The store's answer from its form, or undefined without a resolution (a form sent by hand): no
 * answer is a safe default. A refund carries its amount; a refusal always carries its note, even
 * empty, so the API asks for it; otherwise an empty note stays out.
 */
export function answerBody(
  values: Partial<AnswerValues>,
  version: number,
): ClaimAnswer | undefined {
  const resolution = values.resolution;
  if (!isResolution(resolution)) return undefined;
  const note = values.note?.trim() ?? '';
  switch (resolution) {
    case 'refund':
      return {
        version,
        resolution,
        refundAmount: values.refundAmount?.trim() ?? '',
        ...(note !== '' && { note }),
      };
    case 'replace':
      return { version, resolution, ...(note !== '' && { note }) };
    case 'rejected':
      return { version, resolution, note };
  }
}
