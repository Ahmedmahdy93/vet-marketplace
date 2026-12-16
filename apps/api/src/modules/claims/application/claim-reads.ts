import { DomainError } from '@vet/contracts';
import { type Language, pickTranslation } from '@vet/i18n';
import type { Money } from '@vet/money';
import type { OrderLine } from '../../orders/index.js';
import {
  actionsFor,
  type Claim,
  type ClaimAction,
  type ClaimPhoto,
  type ClaimReader,
  type ClaimStatus,
  type ClaimStep,
  effectiveStatus,
  refundCeiling,
} from '../domain/claim.js';
import type {
  ClaimListFilter,
  ClaimsRepository,
  LanguageOrder,
  OrderSource,
  PhotoStorage,
} from './ports.js';

/** The line a claim is about, as the order froze it. */
export interface ClaimLine {
  /** The product's name in the response's language, else the next language the order has. */
  readonly productName: string | null;
  readonly itemCode: string | null;
  readonly packQuantity: number | null;
  readonly packUnit: string | null;
  /** Packs delivered on the line. */
  readonly quantity: number;
}

export interface ClaimSummary {
  readonly claim: Claim;
  /** As readers see it: an answer whose dispute time passed stands, so it reads as closed. */
  readonly status: ClaimStatus;
  readonly line: ClaimLine | null;
}

export interface ClaimView extends ClaimSummary {
  /** The most a refund may be: the packs claimed at the price paid. */
  readonly refundCeiling: Money;
  readonly photos: readonly ClaimPhoto[];
  readonly history: readonly ClaimStep[];
  /** What the reader may do now. */
  readonly actions: readonly ClaimAction[];
}

export interface ClaimPage {
  readonly items: readonly ClaimSummary[];
  readonly nextCursor: string | null;
}

/** Whose claims: the buyer's organization, the store's team or staff, who read every claim. */
export type ClaimReaderScope =
  | { readonly kind: 'buyer'; readonly organizationId: string }
  | { readonly kind: 'seller'; readonly sellerId: string }
  | { readonly kind: 'staff' };

/**
 * Reading claims from the buyer's, the store's or staff's side: a claim outside the reader's
 * organization or store is not found (404). Product names come from the order's frozen lines.
 */
export class ClaimReads {
  constructor(
    private readonly claims: ClaimsRepository,
    private readonly orders: OrderSource,
    private readonly languages: LanguageOrder,
    private readonly storage: PhotoStorage,
  ) {}

  async list(
    scope: ClaimReaderScope,
    filter: ClaimListFilter,
    language: Language,
    now = new Date(),
  ): Promise<ClaimPage> {
    const rows = await this.claims.list(
      {
        ...filter,
        organizationId: scope.kind === 'buyer' ? scope.organizationId : filter.organizationId,
        sellerId: scope.kind === 'seller' ? scope.sellerId : filter.sellerId,
      },
      now,
    );
    const page = rows.slice(0, filter.limit);
    const lines = await this.lines(page, language);
    const last = page.at(-1);
    return {
      items: page.map((claim) => ({
        claim,
        status: effectiveStatus(claim, now),
        line: lines.get(claim.orderLineId) ?? null,
      })),
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }

  async get(
    scope: ClaimReaderScope,
    claimId: string,
    language: Language,
    now = new Date(),
  ): Promise<ClaimView> {
    const claim = await this.visible(scope, claimId);
    const [lines, photos, history] = await Promise.all([
      this.lines([claim], language),
      this.claims.photosOf([claim.id]),
      this.claims.stepsOf(claim.id),
    ]);
    return {
      claim,
      status: effectiveStatus(claim, now),
      line: lines.get(claim.orderLineId) ?? null,
      refundCeiling: refundCeiling(claim),
      photos: photos.get(claim.id) ?? [],
      history,
      actions: actionsFor(claim, readerOf(scope), now),
    };
  }

  /** A five-minute link to one of the claim's photos. */
  async photoUrl(
    scope: ClaimReaderScope,
    claimId: string,
    photoId: string,
  ): Promise<{ readonly url: string; readonly expiresAt: Date }> {
    const claim = await this.visible(scope, claimId);
    const photo = ((await this.claims.photosOf([claim.id])).get(claim.id) ?? []).find(
      (candidate) => candidate.id === photoId,
    );
    if (photo === undefined) throw new DomainError('common.not_found');
    return this.storage.signedDownloadUrl(photo.storageKey);
  }

  private async visible(scope: ClaimReaderScope, claimId: string): Promise<Claim> {
    const claim = await this.claims.find(claimId);
    if (claim === undefined || !readable(scope, claim)) throw new DomainError('common.not_found');
    return claim;
  }

  private async lines(
    claims: readonly Claim[],
    language: Language,
  ): Promise<ReadonlyMap<string, ClaimLine>> {
    if (claims.length === 0) return new Map();
    const [lines, order] = await Promise.all([
      this.orders.lines(claims.map((claim) => claim.orderLineId)),
      this.languages.order(language),
    ]);
    return new Map([...lines.values()].map((line) => [line.id, claimLine(line, order)]));
  }
}

function readable(scope: ClaimReaderScope, claim: Claim): boolean {
  switch (scope.kind) {
    case 'buyer':
      return claim.organizationId === scope.organizationId;
    case 'seller':
      return claim.sellerId === scope.sellerId;
    case 'staff':
      return true;
  }
}

function readerOf(scope: ClaimReaderScope): ClaimReader {
  return scope.kind;
}

function claimLine(line: OrderLine, order: readonly string[]): ClaimLine {
  const name = pickTranslation(line.names, order) ?? line.names[0];
  return {
    productName: name?.name ?? null,
    itemCode: line.itemCode,
    packQuantity: line.packQuantity,
    packUnit: line.packUnit,
    quantity: line.quantity,
  };
}
