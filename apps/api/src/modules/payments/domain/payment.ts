import type { Money } from '@vet/money';
import type { AuditRecord } from '../../../shared/events/audit.js';

/**
 * A payment is what an order costs the buyer and whether the money is in (architecture doc,
 * "Core tables": one live payment per order; the seller confirms it, or staff for own stock).
 * Release 1 has two methods, both confirmed by hand: cash on delivery and InstaPay, which the
 * buyer transfers to the seller (or to the platform for its own store) and proves with the
 * transfer's reference or a screenshot (spec, "Order flow").
 */
export const PAYMENT_METHODS = ['cod', 'instapay'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

/**
 * pending until the money is in; confirmed once it is; failed when the order ends before any
 * money came in; refund_due when it ends after; refunded once the money went back.
 */
export const PAYMENT_STATUSES = [
  'pending',
  'confirmed',
  'failed',
  'refund_due',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export function isPaymentStatus(value: string): value is PaymentStatus {
  return (PAYMENT_STATUSES as readonly string[]).includes(value);
}

/** Who confirmed: the seller's team, staff (own stock), or the order's delivery (a marketplace seller's cash on delivery). */
export const CONFIRMED_BY_KINDS = ['seller', 'staff', 'delivery'] as const;
export type ConfirmedByKind = (typeof CONFIRMED_BY_KINDS)[number];

export function isConfirmedByKind(value: string): value is ConfirmedByKind {
  return (CONFIRMED_BY_KINDS as readonly string[]).includes(value);
}

/** How the order ended, for a payment that failed or is owed back. */
export const CLOSED_REASONS = ['order_rejected', 'order_cancelled', 'delivery_failed'] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];

export function isClosedReason(value: string): value is ClosedReason {
  return (CLOSED_REASONS as readonly string[]).includes(value);
}

/** The Orders events that end an order, and the reason its payment records. */
export const ORDER_END_REASONS: Readonly<Record<string, ClosedReason>> = {
  'orders.OrderRejected': 'order_rejected',
  'orders.OrderCancelled': 'order_cancelled',
  'orders.OrderDeliveryFailed': 'delivery_failed',
};

export interface Payment {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly checkoutId: string;
  readonly organizationId: string;
  readonly sellerId: string;
  readonly sellerIsPlatform: boolean;
  readonly method: PaymentMethod;
  /** The order's total due. */
  readonly amount: Money;
  readonly status: PaymentStatus;
  /** Where an InstaPay order is paid: the seller's address when the order was placed. */
  readonly instapayAddress: string | null;
  readonly confirmedAt: Date | null;
  /** The person who confirmed; null when the delivery step did. */
  readonly confirmedBy: string | null;
  readonly confirmedByKind: ConfirmedByKind | null;
  readonly closedReason: ClosedReason | null;
  readonly refundedAt: Date | null;
  readonly refundedBy: string | null;
  readonly refundReference: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export const PROOF_STATUSES = ['submitted', 'accepted', 'rejected'] as const;
export type ProofStatus = (typeof PROOF_STATUSES)[number];

export function isProofStatus(value: string): value is ProofStatus {
  return (PROOF_STATUSES as readonly string[]).includes(value);
}

/** What a buyer sends after an InstaPay transfer: its reference, a file of it, or both. */
export interface PaymentProof {
  readonly id: string;
  readonly paymentId: string;
  readonly reference: string | null;
  readonly storageKey: string | null;
  readonly contentType: string | null;
  readonly sizeBytes: number | null;
  readonly submittedBy: string;
  readonly status: ProofStatus;
  readonly reviewedAt: Date | null;
  readonly reviewedBy: string | null;
  readonly rejectionReason: string | null;
  readonly createdAt: Date;
}

/** A seller's InstaPay account: where buyers transfer for its orders; no address while InstaPay is off. */
export interface InstapayAccount {
  readonly sellerId: string;
  readonly address: string | null;
  readonly version: number;
  readonly updatedAt: Date;
  readonly updatedBy: string;
}

/** Proofs one payment takes at most, rejected ones included. */
export const MAX_PROOFS = 5;
/** The longest reason a rejection carries, as in Orders. */
export const MAX_REASON_LENGTH = 500;
/** A transfer or refund reference: up to 100 visible characters, inner spaces allowed. */
export const REFERENCE_PATTERN = /^[!-~]([ -~]{0,98}[!-~])?$/;
/** An InstaPay payment address (name@instapay) or the Egyptian mobile number registered with InstaPay. */
export const INSTAPAY_ADDRESS_PATTERN = /^([a-z0-9][a-z0-9._-]{0,62}@instapay|01[0125][0-9]{8})$/;

/**
 * What a person typed as an InstaPay address, in the form the table keeps: an address in lower
 * case, a mobile number without spaces or dashes and with its leading 0 (+20 and 0020 dropped).
 * Undefined when it is neither.
 */
export function normalizeInstapayAddress(input: string): string | undefined {
  const trimmed = input.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return INSTAPAY_ADDRESS_PATTERN.test(trimmed) ? trimmed : undefined;
  }
  let digits = trimmed.replace(/[\s-]/g, '');
  if (digits.startsWith('+20')) digits = `0${digits.slice(3)}`;
  else if (digits.startsWith('0020')) digits = `0${digits.slice(4)}`;
  else if (/^1[0125][0-9]{8}$/.test(digits)) digits = `0${digits}`;
  return INSTAPAY_ADDRESS_PATTERN.test(digits) ? digits : undefined;
}

/**
 * An address as the audit log may keep it (CLAUDE.md: audit entries never hold personal
 * values, and a mobile number may be a person's): the start and the end, enough to tell two
 * apart.
 */
export function maskInstapayAddress(address: string): string {
  const at = address.indexOf('@');
  if (at >= 0) return `${address.slice(0, Math.min(2, at))}***${address.slice(at)}`;
  return `${address.slice(0, 3)}*****${address.slice(-3)}`;
}

/** Who acts on a payment, and through which door. */
export type PaymentSide =
  | { readonly kind: 'buyer'; readonly organizationId: string; readonly userId: string }
  | { readonly kind: 'seller'; readonly sellerId: string; readonly userId: string }
  | { readonly kind: 'staff'; readonly userId: string }
  | { readonly kind: 'system' };

/** Whether the side may see the payment at all; anything else answers 404. */
export function visibleTo(payment: Payment, side: PaymentSide): boolean {
  switch (side.kind) {
    case 'buyer':
      return payment.organizationId === side.organizationId;
    case 'seller':
      return payment.sellerId === side.sellerId;
    case 'staff':
    case 'system':
      return true;
  }
}

/** What a person does to a payment: confirm that the money is in, or record that it went back. */
export type PaymentStep = 'confirm' | 'refund';

/**
 * Where a step takes the payment, or undefined when it cannot from its status. Confirming says
 * the money is in: a pending payment is confirmed, and an InstaPay payment that failed because
 * its order ended first (the buyer may have transferred anyway) becomes owed back. Refunding
 * records that money owed back went back.
 */
export function stepTarget(payment: Payment, step: PaymentStep): PaymentStatus | undefined {
  if (step === 'refund') return payment.status === 'refund_due' ? 'refunded' : undefined;
  if (payment.status === 'pending') return 'confirmed';
  if (payment.status === 'failed' && payment.method === 'instapay') return 'refund_due';
  return undefined;
}

/** Why a step is refused, as an error code and its params; the use case throws it. */
export type Refusal =
  | {
      readonly code: 'payments.invalid_status_transition';
      readonly params: { readonly status: string; readonly to: string };
    }
  | { readonly code: 'payments.cod_confirmed_by_delivery' | 'payments.not_own_stock' };

/** Who may confirm, reject proofs and refund: the seller's team, or staff. */
export type ReviewerKind = 'seller' | 'staff';

/**
 * Why a reviewer may not take `step` on the payment now, or undefined when it may. Staff act on
 * the platform store's payments only (a marketplace seller's money never reaches the platform),
 * and a marketplace seller's cash on delivery is confirmed by marking the order delivered.
 */
export function stepRefusal(
  payment: Payment,
  step: PaymentStep,
  reviewer: ReviewerKind,
): Refusal | undefined {
  if (reviewer === 'staff' && !payment.sellerIsPlatform) return { code: 'payments.not_own_stock' };
  if (stepTarget(payment, step) === undefined) {
    return {
      code: 'payments.invalid_status_transition',
      params: { status: payment.status, to: step === 'confirm' ? 'confirmed' : 'refunded' },
    };
  }
  if (step === 'confirm' && payment.method === 'cod' && !payment.sellerIsPlatform) {
    return { code: 'payments.cod_confirmed_by_delivery' };
  }
  return undefined;
}

/** What an order's end does to its payment: nothing came in, or what came in is owed back. */
export function statusAfterOrderEnded(payment: Payment): 'failed' | 'refund_due' | undefined {
  if (payment.status === 'pending') return 'failed';
  if (payment.status === 'confirmed') return 'refund_due';
  return undefined;
}

/** Whether the order's delivery confirms the payment: a marketplace seller's cash, collected at the door. */
export function confirmedByDelivery(payment: Payment): boolean {
  return payment.method === 'cod' && !payment.sellerIsPlatform && payment.status === 'pending';
}

/**
 * Why a buyer may not send a proof now, or undefined when it may: InstaPay payments take proofs
 * until they are confirmed, also once the order ended, so a transfer made anyway can be owed back.
 */
export function proofRefusal(
  payment: Payment,
  proofCount: number,
):
  | {
      readonly code: 'payments.proof_not_expected';
      readonly params: { readonly method: string; readonly status: string };
    }
  | { readonly code: 'payments.too_many_proofs'; readonly params: { readonly max: number } }
  | undefined {
  if (
    payment.method !== 'instapay' ||
    (payment.status !== 'pending' && payment.status !== 'failed')
  ) {
    return {
      code: 'payments.proof_not_expected',
      params: { method: payment.method, status: payment.status },
    };
  }
  if (proofCount >= MAX_PROOFS) {
    return { code: 'payments.too_many_proofs', params: { max: MAX_PROOFS } };
  }
  return undefined;
}

/** What the reader may do now, so screens draw only the buttons the API allows. */
export const PAYMENT_ACTIONS = ['submit_proof', 'confirm', 'reject_proof', 'refund'] as const;
export type PaymentAction = (typeof PAYMENT_ACTIONS)[number];

export function nextActions(
  payment: Payment,
  proofs: readonly PaymentProof[],
  audience: 'buyer' | ReviewerKind,
): PaymentAction[] {
  if (audience === 'buyer') {
    return proofRefusal(payment, proofs.length) === undefined ? ['submit_proof'] : [];
  }
  const actions: PaymentAction[] = [];
  if (stepRefusal(payment, 'confirm', audience) === undefined) actions.push('confirm');
  if (
    (audience === 'seller' || payment.sellerIsPlatform) &&
    proofs.some((proof) => proof.status === 'submitted')
  ) {
    actions.push('reject_proof');
  }
  if (stepRefusal(payment, 'refund', audience) === undefined) actions.push('refund');
  return actions;
}

/** The event each status change publishes. */
export const PAYMENT_EVENTS: Readonly<Partial<Record<PaymentStatus, string>>> = {
  confirmed: 'payments.PaymentConfirmed',
  failed: 'payments.PaymentFailed',
  refund_due: 'payments.PaymentRefundDue',
  refunded: 'payments.PaymentRefunded',
};

/**
 * The payload of a payment's events: ids, the order number, the method, the amount and the
 * status, never where the money was sent (the address may be a person's number).
 */
export function paymentPayload(payment: Payment): Record<string, unknown> {
  return {
    paymentId: payment.id,
    orderId: payment.orderId,
    orderNumber: payment.orderNumber,
    checkoutId: payment.checkoutId,
    organizationId: payment.organizationId,
    sellerId: payment.sellerId,
    sellerIsPlatform: payment.sellerIsPlatform,
    method: payment.method,
    amount: payment.amount.toJSON(),
    status: payment.status,
    confirmedByKind: payment.confirmedByKind,
    closedReason: payment.closedReason,
    refundReference: payment.refundReference,
  };
}

/** The payload of a proof's events; a rejection carries its reason, which the buyer reads. */
export function proofPayload(payment: Payment, proof: PaymentProof): Record<string, unknown> {
  return {
    proofId: proof.id,
    paymentId: payment.id,
    orderId: payment.orderId,
    orderNumber: payment.orderNumber,
    organizationId: payment.organizationId,
    sellerId: payment.sellerId,
    sellerIsPlatform: payment.sellerIsPlatform,
    amount: payment.amount.toJSON(),
    status: proof.status,
    hasReference: proof.reference !== null,
    hasFile: proof.storageKey !== null,
    rejectionReason: proof.rejectionReason,
  };
}

/** The audit log's record of a person's step on a payment. */
export function paymentAudit(before: Payment, after: Payment): AuditRecord {
  const refunded = after.status === 'refunded';
  return {
    action: `payment.${after.status}`,
    entityType: 'payments.payment',
    entityId: after.id,
    changedFields:
      refunded && after.refundReference !== null ? ['status', 'refundReference'] : ['status'],
    before: { status: before.status },
    after: {
      status: after.status,
      ...(refunded && after.refundReference !== null
        ? { refundReference: after.refundReference }
        : {}),
    },
  };
}

/** The audit log's record of a rejected proof, with the reason the buyer reads. */
export function proofRejectionAudit(proof: PaymentProof): AuditRecord {
  return {
    action: 'payment_proof.rejected',
    entityType: 'payments.payment_proof',
    entityId: proof.id,
    changedFields: ['status'],
    before: { status: 'submitted' },
    after: { status: proof.status, reason: proof.rejectionReason },
  };
}

/** The audit log's record of a change to where a seller's InstaPay money goes, the address masked. */
export function instapayAccountAudit(
  before: InstapayAccount | undefined,
  after: InstapayAccount,
): AuditRecord {
  const masked = (address: string | null | undefined) =>
    address === null || address === undefined ? null : maskInstapayAddress(address);
  return {
    action: after.address === null ? 'instapay_account.turned_off' : 'instapay_account.set',
    entityType: 'payments.instapay_account',
    entityId: after.sellerId,
    changedFields: ['address'],
    before: { address: masked(before?.address) },
    after: { address: masked(after.address) },
  };
}
