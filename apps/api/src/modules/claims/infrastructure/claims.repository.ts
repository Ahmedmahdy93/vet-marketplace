import { isLanguage, type Language } from '@vet/i18n';
import { Money, Percent } from '@vet/money';
import { type ExpressionBuilder, type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  ClaimChange,
  ClaimListFilter,
  ClaimsRepository,
  NewClaim,
  NewPhoto,
  NewStep,
} from '../application/ports.js';
import {
  type Claim,
  type ClaimPhoto,
  type ClaimStatus,
  type ClaimStep,
  IN_PROGRESS,
  isActorKind,
  isClaimKind,
  isClaimStatus,
  isResolution,
  isResolverKind,
} from '../domain/claim.js';
import type { ClaimPhotos, Claims, DB, StatusChanges } from './database.types.js';

export class KyselyClaimsRepository implements ClaimsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(claim: NewClaim): Promise<Claim | undefined> {
    const row = await this.db.query
      .insertInto('claims')
      .values({
        organizationId: claim.organizationId,
        organizationName: claim.organizationName,
        openedBy: claim.openedBy,
        sellerId: claim.sellerId,
        sellerName: claim.sellerName,
        sellerIsPlatform: claim.sellerIsPlatform,
        orderId: claim.orderId,
        orderNumber: claim.orderNumber,
        orderLineId: claim.orderLineId,
        productId: claim.productId,
        unitPrice: claim.unitPrice.toJSON(),
        commissionPercent: claim.commissionPercent.toJSON(),
        kind: claim.kind,
        quantity: claim.quantity,
        description: claim.description,
        descriptionLanguageCode: claim.descriptionLanguage,
        answerBy: claim.answerBy,
      })
      .onConflict((oc) =>
        oc
          .column('orderLineId')
          .where('status', 'in', [...IN_PROGRESS])
          .doNothing(),
      )
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toClaim(row);
  }

  async insertPhotos(
    claimId: string,
    photos: readonly NewPhoto[],
  ): Promise<readonly ClaimPhoto[] | undefined> {
    if (photos.length === 0) return [];
    const rows = await this.db.query
      .insertInto('claimPhotos')
      .values(
        photos.map((photo) => ({
          claimId,
          position: photo.position,
          storageKey: photo.storageKey,
          contentType: photo.contentType,
          sizeBytes: photo.sizeBytes,
        })),
      )
      .onConflict((oc) => oc.column('storageKey').doNothing())
      .returningAll()
      .execute();
    if (rows.length !== photos.length) return undefined;
    return rows.map(toPhoto).sort((a, b) => a.position - b.position);
  }

  async insertStep(step: NewStep): Promise<ClaimStep> {
    const row = await this.db.query
      .insertInto('statusChanges')
      .values({
        claimId: step.claimId,
        fromStatus: step.fromStatus,
        toStatus: step.toStatus,
        actorKind: step.actorKind,
        changedBy: step.changedBy,
        resolution: step.resolution,
        refundAmount: step.refundAmount?.toJSON() ?? null,
        note: step.note,
        noteLanguageCode: step.noteLanguage,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStep(row);
  }

  async find(claimId: string): Promise<Claim | undefined> {
    const row = await this.db.query
      .selectFrom('claims')
      .selectAll()
      .where('id', '=', claimId)
      .executeTakeFirst();
    return row === undefined ? undefined : toClaim(row);
  }

  async lock(claimId: string): Promise<Claim | undefined> {
    const row = await this.db.query
      .selectFrom('claims')
      .selectAll()
      .where('id', '=', claimId)
      .forUpdate()
      .executeTakeFirst();
    return row === undefined ? undefined : toClaim(row);
  }

  async claimsOfLine(orderLineId: string): Promise<readonly Claim[]> {
    const rows = await this.db.query
      .selectFrom('claims')
      .selectAll()
      .where('orderLineId', '=', orderLineId)
      .orderBy('createdAt')
      .execute();
    return rows.map(toClaim);
  }

  async update(
    claimId: string,
    from: readonly ClaimStatus[],
    expectedVersion: number,
    change: ClaimChange,
  ): Promise<Claim | undefined> {
    const row = await this.db.query
      .updateTable('claims')
      .set({
        status: change.status,
        ...(change.resolution === undefined ? {} : { resolution: change.resolution }),
        ...(change.refundAmount === undefined
          ? {}
          : { refundAmount: change.refundAmount?.toJSON() ?? null }),
        ...(change.resolutionNote === undefined ? {} : { resolutionNote: change.resolutionNote }),
        ...(change.resolutionNoteLanguage === undefined
          ? {}
          : { resolutionNoteLanguageCode: change.resolutionNoteLanguage }),
        ...(change.resolvedByKind === undefined ? {} : { resolvedByKind: change.resolvedByKind }),
        ...(change.resolvedBy === undefined ? {} : { resolvedBy: change.resolvedBy }),
        ...(change.resolvedAt === undefined ? {} : { resolvedAt: change.resolvedAt }),
        ...(change.disputeReason === undefined ? {} : { disputeReason: change.disputeReason }),
        ...(change.disputeReasonLanguage === undefined
          ? {}
          : { disputeReasonLanguageCode: change.disputeReasonLanguage }),
        ...(change.disputedAt === undefined ? {} : { disputedAt: change.disputedAt }),
        ...(change.disputeBy === undefined ? {} : { disputeBy: change.disputeBy }),
        ...(change.closedAt === undefined ? {} : { closedAt: change.closedAt }),
        version: sql`version + 1`,
        updatedAt: sql`now()`,
      })
      .where('id', '=', claimId)
      .where('status', 'in', [...from])
      .where('version', '=', expectedVersion)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toClaim(row);
  }

  async list(filter: ClaimListFilter, now: Date): Promise<readonly Claim[]> {
    let query = this.db.query.selectFrom('claims').selectAll();
    if (filter.organizationId !== undefined) {
      query = query.where('organizationId', '=', filter.organizationId);
    }
    if (filter.sellerId !== undefined) query = query.where('sellerId', '=', filter.sellerId);
    if (filter.orderId !== undefined) query = query.where('orderId', '=', filter.orderId);
    if (filter.status !== undefined) {
      const status = filter.status;
      query = query.where((eb) => readsAs(eb, status, now));
    }
    if (filter.unanswered === true) {
      query = query.where('status', '=', 'open').where('answerBy', '<=', now);
    }
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    const rows = await query
      .orderBy('id', 'desc')
      .limit(filter.limit + 1)
      .execute();
    return rows.map(toClaim);
  }

  async photosOf(claimIds: readonly string[]): Promise<ReadonlyMap<string, readonly ClaimPhoto[]>> {
    const photos = new Map<string, ClaimPhoto[]>();
    if (claimIds.length === 0) return photos;
    const rows = await this.db.query
      .selectFrom('claimPhotos')
      .selectAll()
      .where('claimId', 'in', [...claimIds])
      .orderBy('claimId')
      .orderBy('position')
      .execute();
    for (const row of rows) {
      const list = photos.get(row.claimId) ?? [];
      list.push(toPhoto(row));
      photos.set(row.claimId, list);
    }
    return photos;
  }

  async stepsOf(claimId: string): Promise<readonly ClaimStep[]> {
    const rows = await this.db.query
      .selectFrom('statusChanges')
      .selectAll()
      .where('claimId', '=', claimId)
      .orderBy('createdAt')
      .execute();
    return rows.map(toStep);
  }

  async standing(now: Date, limit: number): Promise<readonly Claim[]> {
    const rows = await this.db.query
      .selectFrom('claims')
      .selectAll()
      .where('status', '=', 'resolved')
      .where('disputeBy', '<=', now)
      .orderBy('disputeBy')
      .limit(limit)
      .execute();
    return rows.map(toClaim);
  }
}

/** The claims a reader sees in `status`: an answer whose dispute time passed reads as closed. */
function readsAs(eb: ExpressionBuilder<DB, 'claims'>, status: ClaimStatus, now: Date) {
  switch (status) {
    case 'resolved':
      return eb.and([eb('status', '=', 'resolved'), eb('disputeBy', '>', now)]);
    case 'closed':
      return eb.or([
        eb('status', '=', 'closed'),
        eb.and([eb('status', '=', 'resolved'), eb('disputeBy', '<=', now)]),
      ]);
    default:
      return eb('status', '=', status);
  }
}

function language(value: string | null): Language | null {
  if (value === null) return null;
  if (!isLanguage(value)) throw new Error(`Unknown language ${value}`);
  return value;
}

function requiredLanguage(value: string): Language {
  const parsed = language(value);
  if (parsed === null) throw new Error('A claim needs a language');
  return parsed;
}

function status(value: string): ClaimStatus {
  if (!isClaimStatus(value)) throw new Error(`Unknown claim status ${value}`);
  return value;
}

function toClaim(row: Selectable<Claims>): Claim {
  if (!isClaimKind(row.kind)) throw new Error(`Unknown claim kind ${row.kind}`);
  const resolution = row.resolution;
  if (resolution !== null && !isResolution(resolution)) {
    throw new Error(`Unknown resolution ${resolution}`);
  }
  const resolvedByKind = row.resolvedByKind;
  if (resolvedByKind !== null && !isResolverKind(resolvedByKind)) {
    throw new Error(`Unknown resolver ${resolvedByKind}`);
  }
  return {
    id: row.id,
    number: row.number,
    organizationId: row.organizationId,
    organizationName: row.organizationName,
    openedBy: row.openedBy,
    sellerId: row.sellerId,
    sellerName: row.sellerName,
    sellerIsPlatform: row.sellerIsPlatform,
    orderId: row.orderId,
    orderNumber: row.orderNumber,
    orderLineId: row.orderLineId,
    productId: row.productId,
    unitPrice: Money.of(row.unitPrice),
    commissionPercent: Percent.of(row.commissionPercent),
    kind: row.kind,
    quantity: row.quantity,
    description: row.description,
    descriptionLanguage: requiredLanguage(row.descriptionLanguageCode),
    status: status(row.status),
    resolution,
    refundAmount: row.refundAmount === null ? null : Money.of(row.refundAmount),
    resolutionNote: row.resolutionNote,
    resolutionNoteLanguage: language(row.resolutionNoteLanguageCode),
    resolvedByKind,
    resolvedBy: row.resolvedBy,
    resolvedAt: row.resolvedAt,
    disputeReason: row.disputeReason,
    disputeReasonLanguage: language(row.disputeReasonLanguageCode),
    disputedAt: row.disputedAt,
    answerBy: row.answerBy,
    disputeBy: row.disputeBy,
    closedAt: row.closedAt,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toPhoto(row: Selectable<ClaimPhotos>): ClaimPhoto {
  return {
    id: row.id,
    claimId: row.claimId,
    position: row.position,
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: Number(row.sizeBytes),
    createdAt: row.createdAt,
  };
}

function toStep(row: Selectable<StatusChanges>): ClaimStep {
  if (!isActorKind(row.actorKind)) throw new Error(`Unknown actor ${row.actorKind}`);
  const resolution = row.resolution;
  if (resolution !== null && !isResolution(resolution)) {
    throw new Error(`Unknown resolution ${resolution}`);
  }
  return {
    id: row.id,
    claimId: row.claimId,
    fromStatus: row.fromStatus === null ? null : status(row.fromStatus),
    toStatus: status(row.toStatus),
    actorKind: row.actorKind,
    changedBy: row.changedBy,
    resolution,
    refundAmount: row.refundAmount === null ? null : Money.of(row.refundAmount),
    note: row.note,
    noteLanguage: language(row.noteLanguageCode),
    createdAt: row.createdAt,
  };
}
