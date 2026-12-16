import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { type Language, languageOfText } from '@vet/i18n';
import type { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  type ActorKind,
  type Answer,
  answerByFrom,
  answerFacts,
  type Claim,
  type ClaimAction,
  claimableQuantity,
  claimFacts,
  type ClaimKind,
  claimWindowEnd,
  disputeByFrom,
  IN_PROGRESS,
  refundOf,
  refundRefusal,
  stepAudit,
  stepRefusal,
} from '../domain/claim.js';
import type {
  ClaimChange,
  ClaimsRepository,
  EventPublisher,
  NewPhoto,
  OrderSource,
  PhotoStorage,
  SettingsSource,
} from './ports.js';

/** A member of the buyer's organization, inside the organization's scope. */
export interface BuyerActor {
  readonly organizationId: string;
  readonly userId: string;
}

/** A member of the store's team, inside the store's scope. */
export interface SellerActor {
  readonly sellerId: string;
  readonly userId: string;
}

/** Ops or admin staff. */
export interface StaffActor {
  readonly userId: string;
}

export interface OpenClaimCommand {
  readonly orderId: string;
  readonly orderLineId: string;
  readonly kind: ClaimKind;
  readonly quantity: number;
  readonly description: string;
  /** The keys `POST /v1/uploads` gave for `claim_photo` uploads, once they are done. */
  readonly photos: readonly string[];
}

/** Photos the bucket answered for, before the claim's transaction. */
export interface PreparedPhotos {
  readonly photos: readonly NewPhoto[];
}

/** The claim events: `claims.<name>`, one per step, numbered by the claim's version. */
export type ClaimEventName =
  'ClaimOpened' | 'ClaimResolved' | 'ClaimDisputed' | 'ClaimClosed' | 'ClaimWithdrawn';

/**
 * The steps of a claim. The buyer opens one on a delivered line within the claim window, can take
 * it back while the store has not answered and disputes the store's answer; the store answers
 * (again, until the answer stands); staff decide for good. Each step locks the claim, takes the
 * version the caller read, records the step and publishes its event and an audit entry.
 */
export class ClaimCommands {
  constructor(
    private readonly claims: ClaimsRepository,
    private readonly orders: OrderSource,
    private readonly settings: SettingsSource,
    private readonly storage: PhotoStorage,
    private readonly events: EventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * Asks the bucket for every photo before the claim's transaction (422 `common.validation_failed`
   * with `claims.photo_upload_missing` per missing photo).
   */
  async preparePhotos(keys: readonly string[]): Promise<PreparedPhotos> {
    const found = await Promise.all(keys.map((key) => this.storage.head(key)));
    const problems: DomainErrorItem[] = [];
    const photos: NewPhoto[] = [];
    found.forEach((object, index) => {
      const key = keys[index];
      if (key === undefined) return;
      if (object === undefined) {
        problems.push({ pointer: `/photos/${String(index)}`, code: 'claims.photo_upload_missing' });
        return;
      }
      photos.push({
        position: index + 1,
        storageKey: key,
        contentType: object.contentType ?? 'application/octet-stream',
        sizeBytes: object.sizeBytes,
      });
    });
    if (problems.length > 0) {
      throw new DomainError('common.validation_failed', { count: problems.length }, problems);
    }
    return { photos };
  }

  /**
   * Opens a claim on a line of the organization's delivered order (404 for another
   * organization's), within the claim window from the delivery (409 `claims.order_not_delivered`,
   * `claims.claim_window_closed`), for packs not claimed already (422 `claims.unknown_line`,
   * `claims.quantity_too_large` by pointer), while no other claim on the line is in progress (409
   * `claims.claim_in_progress`). Publishes `claims.ClaimOpened` for the store's team.
   */
  open(
    command: OpenClaimCommand,
    prepared: PreparedPhotos,
    actor: BuyerActor,
    now = new Date(),
  ): Promise<Claim> {
    return this.uow.run(async () => {
      const order = await this.orders.find(command.orderId);
      if (order?.organizationId !== actor.organizationId) {
        throw new DomainError('common.not_found');
      }
      const { claimWindowDays } = await this.settings.current();
      if (order.status === 'closed') {
        throw new DomainError('claims.claim_window_closed', { days: claimWindowDays });
      }
      if (order.status !== 'delivered' || order.deliveredAt === null) {
        throw new DomainError('claims.order_not_delivered', { status: order.status });
      }
      if (now >= claimWindowEnd(order.deliveredAt, claimWindowDays)) {
        throw new DomainError('claims.claim_window_closed', { days: claimWindowDays });
      }
      const line = order.lines.find((candidate) => candidate.id === command.orderLineId);
      if (line === undefined) {
        throw new DomainError('common.validation_failed', { count: 1 }, [
          { pointer: '/orderLineId', code: 'claims.unknown_line' },
        ]);
      }
      const earlier = await this.claims.claimsOfLine(line.id);
      if (earlier.some((claim) => IN_PROGRESS.includes(claim.status))) {
        throw new DomainError('claims.claim_in_progress');
      }
      const available = claimableQuantity(line.quantity, earlier);
      if (command.quantity > available) {
        throw new DomainError('common.validation_failed', { count: 1 }, [
          { pointer: '/quantity', code: 'claims.quantity_too_large', params: { available } },
        ]);
      }
      const description = command.description.trim();
      const claim = await this.claims.insert({
        organizationId: order.organizationId,
        organizationName: order.organizationName,
        openedBy: actor.userId,
        sellerId: order.sellerId,
        sellerName: order.sellerName,
        sellerIsPlatform: order.sellerIsPlatform,
        orderId: order.orderId,
        orderNumber: order.number,
        orderLineId: line.id,
        productId: line.productId,
        unitPrice: line.unitPrice,
        commissionPercent: line.commissionPercent,
        kind: command.kind,
        quantity: command.quantity,
        description,
        descriptionLanguage: languageOfText(description),
        answerBy: answerByFrom(now),
      });
      if (claim === undefined) throw new DomainError('claims.claim_in_progress');
      const photos = await this.claims.insertPhotos(claim.id, prepared.photos);
      if (photos === undefined) throw new DomainError('claims.photo_already_attached');
      await this.claims.insertStep({
        claimId: claim.id,
        fromStatus: null,
        toStatus: 'open',
        actorKind: 'buyer',
        changedBy: actor.userId,
        resolution: null,
        refundAmount: null,
        note: null,
        noteLanguage: null,
      });
      await this.publish(claim, 'ClaimOpened', { answerBy: claim.answerBy.toISOString() });
      return claim;
    });
  }

  /** The buyer takes back a claim the store has not answered yet. Publishes `claims.ClaimWithdrawn`. */
  withdraw(claimId: string, version: number, actor: BuyerActor, now = new Date()): Promise<Claim> {
    return this.uow.run(async () => {
      const claim = await this.lockOwned(claimId, ownedBy(actor));
      this.expect(claim, version, 'withdraw', now);
      const moved = await this.move(claim, { status: 'withdrawn', closedAt: now });
      await this.finish(claim, moved, { kind: 'buyer', userId: actor.userId, note: null });
      await this.publish(moved, 'ClaimWithdrawn', {});
      await this.audit(claim, moved, 'withdrawn');
      return moved;
    });
  }

  /**
   * The buyer disputes the store's answer within `DISPUTE_DAYS` of it (409
   * `claims.dispute_window_closed` after, the answer stands), or asks staff to step in once the
   * store let `ANSWER_DAYS` pass without answering (409 `claims.answer_window_open` before).
   * Publishes `claims.ClaimDisputed` for the store's team; staff find it on the claims desk.
   */
  dispute(
    claimId: string,
    command: { readonly version: number; readonly reason: string },
    actor: BuyerActor,
    now = new Date(),
  ): Promise<Claim> {
    return this.uow.run(async () => {
      const claim = await this.lockOwned(claimId, ownedBy(actor));
      this.expect(claim, command.version, 'dispute', now);
      const reason = command.reason.trim();
      const language = languageOfText(reason);
      const moved = await this.move(claim, {
        status: 'disputed',
        disputeReason: reason,
        disputeReasonLanguage: language,
        disputedAt: now,
      });
      await this.finish(claim, moved, {
        kind: 'buyer',
        userId: actor.userId,
        note: { text: reason, language },
      });
      await this.publish(moved, 'ClaimDisputed', {
        reason,
        resolution: claim.resolution,
        refundAmount: claim.refundAmount?.toJSON() ?? null,
      });
      await this.audit(claim, moved, 'disputed');
      return moved;
    });
  }

  /**
   * The store answers: a refund of at most the packs claimed at the price paid (422
   * `claims.invalid_amount`, `claims.refund_too_large` on `/refundAmount`), a replacement, or a
   * rejection with its reason. It may answer again while the claim is in progress, which gives the
   * buyer `DISPUTE_DAYS` again. Publishes `claims.ClaimResolved` for the buyer.
   */
  resolve(
    claimId: string,
    command: { readonly version: number; readonly answer: Answer },
    actor: SellerActor,
    now = new Date(),
  ): Promise<Claim> {
    return this.uow.run(async () => {
      const claim = await this.lockOwned(claimId, (found) => found.sellerId === actor.sellerId);
      this.expect(claim, command.version, 'resolve', now);
      checkRefund(claim, command.answer);
      const moved = await this.move(claim, {
        status: 'resolved',
        ...answerChange(command.answer),
        resolvedByKind: 'seller',
        resolvedBy: actor.userId,
        resolvedAt: now,
        disputeBy: disputeByFrom(now),
      });
      await this.finish(claim, moved, {
        kind: 'seller',
        userId: actor.userId,
        note: noteOf(command.answer),
      });
      await this.publish(moved, 'ClaimResolved', {
        ...answerFacts(moved),
        disputeBy: moved.disputeBy?.toISOString() ?? null,
      });
      await this.audit(claim, moved, 'resolved');
      return moved;
    });
  }

  /**
   * Staff decide a claim for good (the spec's "admin can step in"), with their reason, whatever
   * the store answered: the claim closes. Publishes `claims.ClaimClosed` (Commission credits the
   * commission on a refund; the buyer and the store's team hear the decision).
   */
  decide(
    claimId: string,
    command: { readonly version: number; readonly answer: Answer },
    actor: StaffActor,
    now = new Date(),
  ): Promise<Claim> {
    return this.uow.run(async () => {
      const claim = await this.lockOwned(claimId, () => true);
      this.expect(claim, command.version, 'decide', now);
      checkRefund(claim, command.answer);
      const moved = await this.move(claim, {
        status: 'closed',
        ...answerChange(command.answer),
        resolvedByKind: 'staff',
        resolvedBy: actor.userId,
        resolvedAt: now,
        closedAt: now,
      });
      await this.finish(claim, moved, {
        kind: 'staff',
        userId: actor.userId,
        note: noteOf(command.answer),
      });
      await this.publish(moved, 'ClaimClosed', closedFacts(moved));
      await this.audit(claim, moved, 'decided');
      return moved;
    });
  }

  /**
   * Closes an answer the buyer did not dispute in time: it stands. Safe to rerun: a claim that
   * moved meanwhile is left as it is. Publishes `claims.ClaimClosed`.
   */
  closeStanding(claimId: string, now: Date): Promise<Claim | undefined> {
    return this.uow.run(async () => {
      const claim = await this.claims.lock(claimId);
      if (claim?.status !== 'resolved' || claim.disputeBy === null || claim.disputeBy > now) {
        return undefined;
      }
      const moved = await this.claims.update(claim.id, ['resolved'], claim.version, {
        status: 'closed',
        closedAt: now,
      });
      if (moved === undefined) return undefined;
      await this.finish(claim, moved, { kind: 'system', userId: null, note: null });
      await this.publish(moved, 'ClaimClosed', closedFacts(moved));
      await this.audit(claim, moved, 'closed');
      return moved;
    });
  }

  private async lockOwned(claimId: string, owns: (claim: Claim) => boolean): Promise<Claim> {
    const claim = await this.claims.lock(claimId);
    if (claim === undefined || !owns(claim)) throw new DomainError('common.not_found');
    return claim;
  }

  /** The caller's version must be the claim's, and the step one the claim allows now. */
  private expect(claim: Claim, version: number, action: ClaimAction, now: Date): void {
    if (claim.version !== version) throw new DomainError('common.version_conflict');
    const refusal = stepRefusal(claim, action, now);
    if (refusal !== undefined) throw new DomainError(refusal.code, refusal.params);
  }

  /** The claim was locked and checked: the update moves it from its status at its version. */
  private async move(claim: Claim, change: ClaimChange): Promise<Claim> {
    const moved = await this.claims.update(claim.id, [claim.status], claim.version, change);
    if (moved === undefined) throw new DomainError('common.version_conflict');
    return moved;
  }

  /** The step's history row: who took it, the answer it gave, and the words with it. */
  private async finish(before: Claim, after: Claim, actor: StepActor): Promise<void> {
    const answered = after.resolvedAt?.getTime() !== before.resolvedAt?.getTime();
    await this.claims.insertStep({
      claimId: after.id,
      fromStatus: before.status,
      toStatus: after.status,
      actorKind: actor.kind,
      changedBy: actor.userId,
      resolution: answered ? after.resolution : null,
      refundAmount: answered ? after.refundAmount : null,
      note: actor.note?.text ?? null,
      noteLanguage: actor.note?.language ?? null,
    });
  }

  /** The audit entry, right after the step's own event. */
  private async audit(before: Claim, after: Claim, action: string): Promise<void> {
    await this.events.publish(
      auditEvent({
        module: 'claims',
        aggregateId: after.id,
        sequenceNumber: after.version,
        record: stepAudit(before, after, action),
      }),
    );
  }

  private async publish(
    claim: Claim,
    event: ClaimEventName,
    extra: Record<string, unknown>,
  ): Promise<void> {
    await this.events.publish({
      type: `claims.${event}`,
      aggregateType: 'claim',
      aggregateId: claim.id,
      sequenceNumber: claim.version,
      payload: { ...claimFacts(claim), ...extra },
    });
  }
}

interface StepNote {
  readonly text: string;
  readonly language: Language;
}

interface StepActor {
  readonly kind: ActorKind;
  /** Null for the system. */
  readonly userId: string | null;
  readonly note: StepNote | null;
}

function ownedBy(actor: BuyerActor): (claim: Claim) => boolean {
  return (claim) => claim.organizationId === actor.organizationId;
}

function checkRefund(claim: Claim, answer: Answer): void {
  const amount: Money | null = refundOf(answer);
  if (amount === null) return;
  const refusal = refundRefusal(claim, amount);
  if (refusal === undefined) return;
  throw new DomainError('common.validation_failed', { count: 1 }, [
    {
      pointer: '/refundAmount',
      code: refusal.code,
      ...('params' in refusal ? { params: refusal.params } : {}),
    },
  ]);
}

function answerChange(
  answer: Answer,
): Pick<ClaimChange, 'resolution' | 'refundAmount' | 'resolutionNote' | 'resolutionNoteLanguage'> {
  const note = noteOf(answer);
  return {
    resolution: answer.resolution,
    refundAmount: refundOf(answer),
    resolutionNote: note?.text ?? null,
    resolutionNoteLanguage: note?.language ?? null,
  };
}

function noteOf(answer: Answer): StepNote | null {
  if (answer.note === null) return null;
  const text = answer.note.trim();
  return { text, language: languageOfText(text) };
}

/** What `claims.ClaimClosed` adds: the answer that stands, who gave it and the line's commission percent. */
function closedFacts(claim: Claim): Record<string, unknown> {
  return {
    ...answerFacts(claim),
    decidedBy: claim.resolvedByKind,
    commissionPercent: claim.commissionPercent.toJSON(),
    closedAt: claim.closedAt?.toISOString() ?? null,
  };
}
