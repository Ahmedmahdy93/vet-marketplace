import type { z } from 'zod';
import type { PaymentPage, PaymentView } from '../application/payment-reads.js';
import { type InstapayAccount, nextActions, type PaymentProof } from '../domain/payment.js';
import type {
  PaymentMethodsResponse,
  PaymentPageResponse,
  PaymentProofResponse,
  PaymentResponse,
} from './schemas.js';

/** Who reads: the buyer's organization, the seller's team or staff. */
export type Audience = 'buyer' | 'seller' | 'staff';

export function paymentBody(
  view: PaymentView,
  audience: Audience,
): z.infer<typeof PaymentResponse> {
  const { payment, proofs } = view;
  return {
    id: payment.id,
    orderId: payment.orderId,
    orderNumber: payment.orderNumber,
    checkoutId: payment.checkoutId,
    organizationId: payment.organizationId,
    sellerId: payment.sellerId,
    sellerIsPlatform: payment.sellerIsPlatform,
    method: payment.method,
    amount: payment.amount.toJSON(),
    status: payment.status,
    instapayAddress: payment.instapayAddress,
    confirmedAt: payment.confirmedAt?.toISOString() ?? null,
    confirmedByKind: payment.confirmedByKind,
    closedReason: payment.closedReason,
    refundedAt: payment.refundedAt?.toISOString() ?? null,
    refundReference: payment.refundReference,
    proofs: proofs.map(proofBody),
    nextActions: nextActions(payment, proofs, audience),
    version: payment.version,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

export function proofBody(proof: PaymentProof): z.infer<typeof PaymentProofResponse> {
  return {
    id: proof.id,
    reference: proof.reference,
    file:
      proof.storageKey === null || proof.contentType === null || proof.sizeBytes === null
        ? null
        : { contentType: proof.contentType, sizeBytes: proof.sizeBytes },
    status: proof.status,
    rejectionReason: proof.rejectionReason,
    reviewedAt: proof.reviewedAt?.toISOString() ?? null,
    createdAt: proof.createdAt.toISOString(),
  };
}

export function pageBody(
  page: PaymentPage,
  audience: Audience,
): z.infer<typeof PaymentPageResponse> {
  return {
    items: page.items.map((view) => paymentBody(view, audience)),
    nextCursor: page.nextCursor,
  };
}

export function methodsBody(
  account: InstapayAccount | undefined,
): z.infer<typeof PaymentMethodsResponse> {
  return {
    cod: true,
    instapay: {
      address: account?.address ?? null,
      version: account?.version ?? 0,
      updatedAt: account?.updatedAt.toISOString() ?? null,
    },
  };
}
