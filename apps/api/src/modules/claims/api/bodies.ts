import { Money } from '@vet/money';
import type { z } from 'zod';
import type { ClaimPage, ClaimSummary, ClaimView } from '../application/claim-reads.js';
import type { Answer, ClaimPhoto, ClaimStep } from '../domain/claim.js';
import type {
  ClaimDecisionRequest,
  ClaimDetailResponse,
  ClaimPageResponse,
  ClaimPhotoResponse,
  ClaimResolveRequest,
  ClaimResponse,
  ClaimStepResponse,
} from './schemas.js';

export function claimBody(summary: ClaimSummary): z.infer<typeof ClaimResponse> {
  const { claim } = summary;
  return {
    id: claim.id,
    number: claim.number,
    status: summary.status,
    kind: claim.kind,
    quantity: claim.quantity,
    description: claim.description,
    descriptionLanguage: claim.descriptionLanguage,
    organizationId: claim.organizationId,
    organizationName: claim.organizationName,
    sellerId: claim.sellerId,
    sellerName: claim.sellerName,
    orderId: claim.orderId,
    orderNumber: claim.orderNumber,
    orderLineId: claim.orderLineId,
    productId: claim.productId,
    line: summary.line,
    unitPrice: claim.unitPrice.toJSON(),
    resolution: claim.resolution,
    refundAmount: claim.refundAmount?.toJSON() ?? null,
    resolutionNote: claim.resolutionNote,
    resolutionNoteLanguage: claim.resolutionNoteLanguage,
    resolvedBy: claim.resolvedByKind,
    resolvedAt: claim.resolvedAt?.toISOString() ?? null,
    disputeReason: claim.disputeReason,
    disputeReasonLanguage: claim.disputeReasonLanguage,
    disputedAt: claim.disputedAt?.toISOString() ?? null,
    answerBy: claim.answerBy.toISOString(),
    disputeBy: claim.disputeBy?.toISOString() ?? null,
    closedAt: claim.closedAt?.toISOString() ?? null,
    version: claim.version,
    createdAt: claim.createdAt.toISOString(),
    updatedAt: claim.updatedAt.toISOString(),
  };
}

export function claimPageBody(page: ClaimPage): z.infer<typeof ClaimPageResponse> {
  return { items: page.items.map(claimBody), nextCursor: page.nextCursor };
}

export function claimDetailBody(view: ClaimView): z.infer<typeof ClaimDetailResponse> {
  return {
    claim: claimBody(view),
    refundCeiling: view.refundCeiling.toJSON(),
    photos: view.photos.map(photoBody),
    history: view.history.map(stepBody),
    actions: [...view.actions],
  };
}

function photoBody(photo: ClaimPhoto): z.infer<typeof ClaimPhotoResponse> {
  return {
    id: photo.id,
    contentType: photo.contentType,
    sizeBytes: photo.sizeBytes,
    createdAt: photo.createdAt.toISOString(),
  };
}

function stepBody(step: ClaimStep): z.infer<typeof ClaimStepResponse> {
  return {
    fromStatus: step.fromStatus,
    toStatus: step.toStatus,
    actorKind: step.actorKind,
    resolution: step.resolution,
    refundAmount: step.refundAmount?.toJSON() ?? null,
    note: step.note,
    noteLanguage: step.noteLanguage,
    createdAt: step.createdAt.toISOString(),
  };
}

/** The store's answer or staff's decision as the use case takes it. */
export function answerOf(
  body: z.infer<typeof ClaimResolveRequest> | z.infer<typeof ClaimDecisionRequest>,
): Answer {
  switch (body.resolution) {
    case 'refund':
      return {
        resolution: 'refund',
        refundAmount: Money.of(body.refundAmount),
        note: body.note ?? null,
      };
    case 'replace':
      return { resolution: 'replace', note: body.note ?? null };
    case 'rejected':
      return { resolution: 'rejected', note: body.note };
  }
}
