import type { Language } from '@vet/i18n';
import { Money, type Percent } from '@vet/money';
import type { AuditRecord } from '../../../shared/events/audit.js';

/** Photos one claim carries, at most; at least one goes with every claim. */
export const MAX_PHOTOS = 5;
/** Days the store has to answer a claim before the buyer may ask staff to step in. */
export const ANSWER_DAYS = 3;
/** Days the buyer has to dispute the store's answer before it stands. */
export const DISPUTE_DAYS = 7;
export const MAX_DESCRIPTION_LENGTH = 2000;
export const MAX_NOTE_LENGTH = 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What is wrong with the packs (architecture doc: CHECK kind IN (defective, expired)). */
export const CLAIM_KINDS = ['defective', 'expired'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

/**
 * A claim's life (spec, "Returns": "the buyer opens a claim with photos within the claim window;
 * the seller resolves it; admin can step in if there is a dispute"): open until the store answers;
 * resolved while the buyer may dispute the answer (the store may answer again meanwhile); disputed
 * until staff decide or the store answers again; closed for good once the answer stood for
 * `DISPUTE_DAYS` or staff decided; withdrawn when the buyer took it back while it was open.
 */
export const CLAIM_STATUSES = ['open', 'resolved', 'disputed', 'closed', 'withdrawn'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** The statuses of a claim still in progress: one per order line at a time. */
export const IN_PROGRESS: readonly ClaimStatus[] = ['open', 'resolved', 'disputed'];

/** The answers (architecture doc: CHECK resolution IN (refund, replace, rejected)). */
export const RESOLUTIONS = ['refund', 'replace', 'rejected'] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

/** Who answered: the store's team, or staff who stepped in. */
export const RESOLVER_KINDS = ['seller', 'staff'] as const;
export type ResolverKind = (typeof RESOLVER_KINDS)[number];

/** Who took a step. The system closes an answer that stood. */
export const ACTOR_KINDS = ['buyer', 'seller', 'staff', 'system'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

/** What the reader of a claim may do now. */
export const CLAIM_ACTIONS = ['withdraw', 'dispute', 'resolve', 'decide'] as const;
export type ClaimAction = (typeof CLAIM_ACTIONS)[number];

export type ClaimReader = 'buyer' | 'seller' | 'staff';

export function isClaimKind(value: string): value is ClaimKind {
  return (CLAIM_KINDS as readonly string[]).includes(value);
}

export function isClaimStatus(value: string): value is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(value);
}

export function isResolution(value: string): value is Resolution {
  return (RESOLUTIONS as readonly string[]).includes(value);
}

export function isResolverKind(value: string): value is ResolverKind {
  return (RESOLVER_KINDS as readonly string[]).includes(value);
}

export function isActorKind(value: string): value is ActorKind {
  return (ACTOR_KINDS as readonly string[]).includes(value);
}

export interface Claim {
  readonly id: string;
  /** What people say on the phone, from 1001. */
  readonly number: string;
  readonly organizationId: string;
  /** The buyer's name as the order froze it. */
  readonly organizationName: string;
  /** The member who opened it: the buyer's messages go to them and the owners. */
  readonly openedBy: string;
  readonly sellerId: string;
  /** The store's name as the order froze it. */
  readonly sellerName: string;
  /** The platform's own store: staff answer for it, and Commission credits nothing. */
  readonly sellerIsPlatform: boolean;
  readonly orderId: string;
  /** Such as 1042-1. */
  readonly orderNumber: string;
  readonly orderLineId: string;
  readonly productId: string;
  /** The price paid per pack: a refund is at most the packs claimed at this price. */
  readonly unitPrice: Money;
  /** The line's commission percent, frozen by the order: Commission credits it on a refund. */
  readonly commissionPercent: Percent;
  readonly kind: ClaimKind;
  /** Faulty packs of the line. */
  readonly quantity: number;
  readonly description: string;
  readonly descriptionLanguage: Language;
  readonly status: ClaimStatus;
  /** The latest answer; null until the store or staff give one. */
  readonly resolution: Resolution | null;
  /** The pounds the store gives back, for a refund. */
  readonly refundAmount: Money | null;
  /** The words that came with the answer: the reason of a rejection (always there), else a note. */
  readonly resolutionNote: string | null;
  readonly resolutionNoteLanguage: Language | null;
  readonly resolvedByKind: ResolverKind | null;
  readonly resolvedBy: string | null;
  readonly resolvedAt: Date | null;
  /** The buyer's words when it last disputed. */
  readonly disputeReason: string | null;
  readonly disputeReasonLanguage: Language | null;
  readonly disputedAt: Date | null;
  /** When the store's time to answer ends; the buyer may ask staff after it. */
  readonly answerBy: Date;
  /** When the buyer's time to dispute the store's latest answer ends. */
  readonly disputeBy: Date | null;
  readonly closedAt: Date | null;
  /** The sequence of the claim's events. */
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ClaimPhoto {
  readonly id: string;
  readonly claimId: string;
  readonly position: number;
  readonly storageKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly createdAt: Date;
}

/** One step of a claim, oldest first. */
export interface ClaimStep {
  readonly id: string;
  readonly claimId: string;
  /** Null on the row that records the opening. */
  readonly fromStatus: ClaimStatus | null;
  readonly toStatus: ClaimStatus;
  readonly actorKind: ActorKind;
  /** Null when the system closed it. */
  readonly changedBy: string | null;
  readonly resolution: Resolution | null;
  readonly refundAmount: Money | null;
  /** The answer's note or reason, the dispute's reason, or staff's reason. */
  readonly note: string | null;
  readonly noteLanguage: Language | null;
  readonly createdAt: Date;
}

export function answerByFrom(openedAt: Date): Date {
  return new Date(openedAt.getTime() + ANSWER_DAYS * DAY_MS);
}

export function disputeByFrom(answeredAt: Date): Date {
  return new Date(answeredAt.getTime() + DISPUTE_DAYS * DAY_MS);
}

/** The end of the claim window: claims are opened within `claimWindowDays` of the delivery. */
export function claimWindowEnd(deliveredAt: Date, claimWindowDays: number): Date {
  return new Date(deliveredAt.getTime() + claimWindowDays * DAY_MS);
}

/**
 * The status a reader sees: an answer whose dispute time passed stands, so the claim reads as
 * closed before the job records it.
 */
export function effectiveStatus(claim: Claim, now: Date): ClaimStatus {
  if (claim.status === 'resolved' && claim.disputeBy !== null && claim.disputeBy <= now) {
    return 'closed';
  }
  return claim.status;
}

/**
 * Packs of a line that can still be claimed: the line's quantity less the packs of its other
 * claims that were not withdrawn or rejected for good.
 */
export function claimableQuantity(lineQuantity: number, claims: readonly Claim[]): number {
  const taken = claims
    .filter(
      (claim) =>
        claim.status !== 'withdrawn' &&
        !(claim.status === 'closed' && claim.resolution === 'rejected'),
    )
    .reduce((sum, claim) => sum + claim.quantity, 0);
  return Math.max(0, lineQuantity - taken);
}

/** The most a refund may be: the packs claimed at the price paid. */
export function refundCeiling(claim: Pick<Claim, 'unitPrice' | 'quantity'>): Money {
  return claim.unitPrice.times(BigInt(claim.quantity));
}

/** An answer as the store or staff give it. */
export type Answer =
  | { readonly resolution: 'refund'; readonly refundAmount: Money; readonly note: string | null }
  | { readonly resolution: 'replace'; readonly note: string | null }
  | { readonly resolution: 'rejected'; readonly note: string };

export function refundOf(answer: Answer): Money | null {
  return answer.resolution === 'refund' ? answer.refundAmount : null;
}

/** Why a refund cannot be the answer, if it cannot. */
export function refundRefusal(
  claim: Pick<Claim, 'unitPrice' | 'quantity'>,
  amount: Money,
):
  | { readonly code: 'claims.invalid_amount' }
  | { readonly code: 'claims.refund_too_large'; readonly params: { readonly maximum: string } }
  | undefined {
  if (!amount.gt(Money.zero()) || !amount.eq(amount.round())) {
    return { code: 'claims.invalid_amount' };
  }
  const ceiling = refundCeiling(claim);
  if (amount.gt(ceiling)) {
    return { code: 'claims.refund_too_large', params: { maximum: ceiling.toJSON() } };
  }
  return undefined;
}

/** The statuses a step may start from. */
export const STEP_FROM: Readonly<Record<ClaimAction, readonly ClaimStatus[]>> = {
  withdraw: ['open'],
  dispute: ['open', 'resolved'],
  resolve: ['open', 'resolved', 'disputed'],
  decide: ['open', 'resolved', 'disputed'],
};

/** Why `action` cannot be taken on the claim now, if it cannot: an error code with its params. */
export function stepRefusal(
  claim: Claim,
  action: ClaimAction,
  now: Date,
):
  | { readonly code: 'claims.claim_not_open'; readonly params: { readonly status: ClaimStatus } }
  | {
      readonly code: 'claims.answer_window_open' | 'claims.dispute_window_closed';
      readonly params: { readonly days: number };
    }
  | undefined {
  const status = effectiveStatus(claim, now);
  if (action === 'dispute' && claim.status === 'resolved' && status === 'closed') {
    return { code: 'claims.dispute_window_closed', params: { days: DISPUTE_DAYS } };
  }
  if (!STEP_FROM[action].includes(status)) {
    return { code: 'claims.claim_not_open', params: { status } };
  }
  if (action === 'dispute' && status === 'open' && now < claim.answerBy) {
    return { code: 'claims.answer_window_open', params: { days: ANSWER_DAYS } };
  }
  return undefined;
}

/** The steps the reader may take now. */
export function actionsFor(claim: Claim, reader: ClaimReader, now: Date): readonly ClaimAction[] {
  const mine: readonly ClaimAction[] =
    reader === 'buyer' ? ['withdraw', 'dispute'] : reader === 'seller' ? ['resolve'] : ['decide'];
  return mine.filter((action) => stepRefusal(claim, action, now) === undefined);
}

/** What every claim event carries: ids, numbers, the store's name and the claim's facts. */
export function claimFacts(claim: Claim): Record<string, unknown> {
  return {
    claimId: claim.id,
    number: claim.number,
    orderId: claim.orderId,
    orderNumber: claim.orderNumber,
    orderLineId: claim.orderLineId,
    organizationId: claim.organizationId,
    openedBy: claim.openedBy,
    sellerId: claim.sellerId,
    sellerName: claim.sellerName,
    sellerIsPlatform: claim.sellerIsPlatform,
    productId: claim.productId,
    kind: claim.kind,
    quantity: claim.quantity,
    status: claim.status,
  };
}

/** The answer as events and the audit log carry it. */
export function answerFacts(claim: Claim): Record<string, unknown> {
  return {
    resolution: claim.resolution,
    refundAmount: claim.refundAmount?.toJSON() ?? null,
    note: claim.resolutionNote,
    resolvedByKind: claim.resolvedByKind,
  };
}

/** The audit log entry of a step a person or the system took on a claim. */
export function stepAudit(before: Claim, after: Claim, action: string): AuditRecord {
  const note =
    after.status === 'disputed' && before.status !== 'disputed'
      ? after.disputeReason
      : after.resolutionNote;
  return {
    action: `claim.${action}`,
    entityType: 'claims.claim',
    entityId: after.id,
    changedFields:
      before.resolution === after.resolution &&
      equalAmounts(before.refundAmount, after.refundAmount)
        ? ['status']
        : ['status', 'resolution', 'refundAmount'],
    before: {
      status: before.status,
      resolution: before.resolution,
      refundAmount: before.refundAmount?.toJSON() ?? null,
    },
    after: {
      status: after.status,
      resolution: after.resolution,
      refundAmount: after.refundAmount?.toJSON() ?? null,
      ...(note === null || action === 'withdrawn' || action === 'closed' ? {} : { note }),
    },
  };
}

function equalAmounts(a: Money | null, b: Money | null): boolean {
  if (a === null || b === null) return a === b;
  return a.eq(b);
}
