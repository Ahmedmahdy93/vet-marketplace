import type { Language } from '@vet/i18n';
import type { Money, Percent } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type { OrderLine, OrderWithLines } from '../../orders/index.js';
import type {
  ActorKind,
  Claim,
  ClaimKind,
  ClaimPhoto,
  ClaimStatus,
  ClaimStep,
  Resolution,
  ResolverKind,
} from '../domain/claim.js';

export interface NewClaim {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly openedBy: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly sellerIsPlatform: boolean;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly orderLineId: string;
  readonly productId: string;
  readonly unitPrice: Money;
  readonly commissionPercent: Percent;
  readonly kind: ClaimKind;
  readonly quantity: number;
  readonly description: string;
  readonly descriptionLanguage: Language;
  readonly answerBy: Date;
}

export interface NewPhoto {
  readonly position: number;
  readonly storageKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

/** The columns a step sets; a field left out stays as it is. */
export interface ClaimChange {
  readonly status: ClaimStatus;
  readonly resolution?: Resolution;
  readonly refundAmount?: Money | null;
  readonly resolutionNote?: string | null;
  readonly resolutionNoteLanguage?: Language | null;
  readonly resolvedByKind?: ResolverKind;
  readonly resolvedBy?: string;
  readonly resolvedAt?: Date;
  readonly disputeReason?: string;
  readonly disputeReasonLanguage?: Language;
  readonly disputedAt?: Date;
  readonly disputeBy?: Date;
  readonly closedAt?: Date;
}

export interface NewStep {
  readonly claimId: string;
  readonly fromStatus: ClaimStatus | null;
  readonly toStatus: ClaimStatus;
  readonly actorKind: ActorKind;
  readonly changedBy: string | null;
  readonly resolution: Resolution | null;
  readonly refundAmount: Money | null;
  readonly note: string | null;
  readonly noteLanguage: Language | null;
}

export interface ClaimListFilter {
  readonly organizationId?: string | undefined;
  readonly sellerId?: string | undefined;
  readonly orderId?: string | undefined;
  /** As readers see it: an answer whose dispute time passed reads as closed. */
  readonly status?: ClaimStatus | undefined;
  /** Open claims the store did not answer in its time: the ones staff may need to chase. */
  readonly unanswered?: boolean | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/** Claims, their photos and their steps: photos and steps are inserted and read, never changed. */
export interface ClaimsRepository {
  /** Undefined when another claim on the order line is in progress. */
  insert(claim: NewClaim): Promise<Claim | undefined>;
  /** By position; undefined when one of the files is on a claim already. */
  insertPhotos(
    claimId: string,
    photos: readonly NewPhoto[],
  ): Promise<readonly ClaimPhoto[] | undefined>;
  insertStep(step: NewStep): Promise<ClaimStep>;
  find(claimId: string): Promise<Claim | undefined>;
  /** Locks the claim for one step (FOR UPDATE). */
  lock(claimId: string): Promise<Claim | undefined>;
  /** Every claim ever opened on the line, whatever its status. */
  claimsOfLine(orderLineId: string): Promise<readonly Claim[]>;
  /**
   * Moves the claim from one of `from` at `expectedVersion`, raising the version; undefined when
   * another change came first.
   */
  update(
    claimId: string,
    from: readonly ClaimStatus[],
    expectedVersion: number,
    change: ClaimChange,
  ): Promise<Claim | undefined>;
  /** Newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: ClaimListFilter, now: Date): Promise<readonly Claim[]>;
  photosOf(claimIds: readonly string[]): Promise<ReadonlyMap<string, readonly ClaimPhoto[]>>;
  /** Oldest first. */
  stepsOf(claimId: string): Promise<readonly ClaimStep[]>;
  /** Answers the buyer did not dispute in time, oldest first: the closing job's work. */
  standing(now: Date, limit: number): Promise<readonly Claim[]>;
}

/** Orders, bound to `OrderLineDirectory`: the order a claim is about and its frozen lines. */
export interface OrderSource {
  find(orderId: string): Promise<OrderWithLines | undefined>;
  lines(lineIds: readonly string[]): Promise<ReadonlyMap<string, OrderLine>>;
}

/** Platform's settings, bound to `Settings`: the claim window. */
export interface SettingsSource {
  current(): Promise<{ readonly claimWindowDays: number }>;
}

/** The uploads bucket (shared/storage), behind a port: claim photos are private. */
export interface PhotoStorage {
  head(
    key: string,
  ): Promise<{ readonly contentType: string | undefined; readonly sizeBytes: number } | undefined>;
  signedDownloadUrl(key: string): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}

/** Organizations' ownership check: 404 for a stranger. */
export interface OrganizationAccessPort {
  require(principal: Principal, organizationId: string): Promise<unknown>;
}

/** Sellers' ownership check: 404 for a stranger. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string): Promise<unknown>;
}

/** Platform's languages: the order to try when picking a product name for a response. */
export interface LanguageOrder {
  order(requested: string): Promise<readonly string[]>;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const CLAIMS_REPOSITORY = Symbol('ClaimsRepository');
export const ORDER_SOURCE = Symbol('OrderSource');
export const SETTINGS_SOURCE = Symbol('SettingsSource');
export const PHOTO_STORAGE = Symbol('PhotoStorage');
export const ORGANIZATION_ACCESS = Symbol('OrganizationAccessPort');
export const SELLER_ACCESS = Symbol('SellerAccessPort');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
