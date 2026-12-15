import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  type ClosedReason,
  confirmedByDelivery,
  PAYMENT_EVENTS,
  type Payment,
  paymentAudit,
  paymentPayload,
  type PaymentProof,
  type PaymentSide,
  type PaymentStep,
  proofPayload,
  proofRefusal,
  proofRejectionAudit,
  type Refusal,
  type ReviewerKind,
  statusAfterOrderEnded,
  stepRefusal,
  stepTarget,
  visibleTo,
} from '../domain/payment.js';
import type {
  EventPublisher,
  NewProof,
  PaymentChange,
  PaymentsRepository,
  ProofStorage,
} from './ports.js';

/** A seller's team member or a staff member reviewing a payment. */
export type ReviewerSide = Extract<PaymentSide, { readonly kind: ReviewerKind }>;
/** A member of the buyer's organization. */
export type BuyerSide = Extract<PaymentSide, { readonly kind: 'buyer' }>;

export interface PaymentStepCommand {
  readonly orderId: string;
  /** The payment's version the caller read; a stale one answers 409 `common.version_conflict`. */
  readonly version: number;
}

export interface RefundCommand extends PaymentStepCommand {
  /** The reference of the transfer that gave the money back, if there is one. */
  readonly reference?: string | null | undefined;
}

/** What a buyer sends after an InstaPay transfer. */
export interface ProofCommand {
  /** The InstaPay transfer's reference. */
  readonly reference?: string | null | undefined;
  /** The key `POST /v1/uploads` gave for a `payment_proof` upload, once it is done. */
  readonly uploadKey?: string | null | undefined;
}

/** A proof checked against the bucket, ready for its transaction. */
export interface PreparedProof {
  readonly reference: string | null;
  readonly file: NewProof['file'];
}

export interface ProofRejection {
  readonly orderId: string;
  readonly proofId: string;
  readonly reason: string;
}

/**
 * The steps people and the order's own events take on a payment (architecture doc, "Payments"),
 * each in one transaction that publishes the payment's event with its new version as the
 * sequence, and an audit record when a person took it. A payment another organization or seller
 * owns answers 404 as if it did not exist; a stale version 409 `common.version_conflict`.
 */
export class PaymentCommands {
  constructor(
    private readonly payments: PaymentsRepository,
    private readonly storage: ProofStorage,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /**
   * The money is in: a pending payment is confirmed and its waiting proofs accepted; an InstaPay
   * payment whose order ended first becomes owed back. Staff confirm the platform store's
   * payments only (409 `payments.not_own_stock`); a marketplace seller's cash on delivery is
   * confirmed by the order's delivery (409 `payments.cod_confirmed_by_delivery`).
   */
  confirm(command: PaymentStepCommand, side: ReviewerSide, now = new Date()): Promise<Payment> {
    return this.step(command, side, 'confirm', () => ({
      confirmedAt: now,
      confirmedBy: side.userId,
      confirmedByKind: side.kind,
    }));
  }

  /** Money owed back went back to the buyer: refund_due becomes refunded, with the transfer's reference if any. */
  refund(command: RefundCommand, side: ReviewerSide, now = new Date()): Promise<Payment> {
    return this.step(command, side, 'refund', () => ({
      refundedAt: now,
      refundedBy: side.userId,
      refundReference: command.reference?.trim() ?? null,
    }));
  }

  /**
   * Checks a buyer's proof before its transaction, since it asks the bucket: the transfer's
   * reference, a `payment_proof` upload or both (422 `payments.proof_empty` for neither), and the
   * file must be in the bucket (422 `payments.proof_upload_missing`).
   */
  async prepareProof(command: ProofCommand): Promise<PreparedProof> {
    const reference = command.reference?.trim() ?? null;
    const uploadKey = command.uploadKey ?? null;
    if (reference === null && uploadKey === null) throw new DomainError('payments.proof_empty');
    if (uploadKey === null) return { reference, file: null };
    const object = await this.storage.head(uploadKey);
    if (object === undefined) throw new DomainError('payments.proof_upload_missing');
    return {
      reference,
      file: {
        storageKey: uploadKey,
        contentType: object.contentType ?? 'application/octet-stream',
        sizeBytes: object.sizeBytes,
      },
    };
  }

  /**
   * Records a prepared proof on the order's payment, which must still take proofs (409
   * `payments.proof_not_expected`, 422 `payments.too_many_proofs`); the file must be on no other
   * proof (409 `payments.proof_already_attached`). Publishes `payments.PaymentProofSubmitted` for
   * the seller's team.
   */
  submitProof(orderId: string, prepared: PreparedProof, side: BuyerSide): Promise<PaymentProof> {
    return this.uow.run(async () => {
      const payment = await this.load(orderId, side);
      const proofs = (await this.payments.proofsOf([payment.id])).get(payment.id) ?? [];
      const refusal = proofRefusal(payment, proofs.length);
      if (refusal !== undefined) throw new DomainError(refusal.code, refusal.params);
      const proof = await this.payments.insertProof({
        paymentId: payment.id,
        reference: prepared.reference,
        file: prepared.file,
        submittedBy: side.userId,
      });
      if (proof === undefined) throw new DomainError('payments.proof_already_attached');
      await this.events.publish({
        type: 'payments.PaymentProofSubmitted',
        aggregateType: 'payment_proof',
        aggregateId: proof.id,
        sequenceNumber: 1,
        payload: proofPayload(payment, proof),
      });
      return proof;
    });
  }

  /**
   * A proof that does not show the money: the reviewer says why (the buyer reads it) and the
   * buyer can send another. 409 `payments.proof_not_open` once the proof was reviewed.
   * Publishes `payments.PaymentProofRejected` and its audit record.
   */
  rejectProof(command: ProofRejection, side: ReviewerSide): Promise<PaymentProof> {
    return this.uow.run(async () => {
      const payment = await this.load(command.orderId, side);
      if (side.kind === 'staff' && !payment.sellerIsPlatform) {
        throw new DomainError('payments.not_own_stock');
      }
      const proof = await this.payments.findProof(payment.id, command.proofId);
      if (proof === undefined) throw new DomainError('common.not_found');
      if (proof.status !== 'submitted') throw new DomainError('payments.proof_not_open');
      const rejected = await this.payments.rejectProof(
        payment.id,
        proof.id,
        side.userId,
        command.reason.trim(),
      );
      if (rejected === undefined) throw new DomainError('payments.proof_not_open');
      await this.events.publish({
        type: 'payments.PaymentProofRejected',
        aggregateType: 'payment_proof',
        aggregateId: rejected.id,
        sequenceNumber: 2,
        payload: proofPayload(payment, rejected),
      });
      await this.events.publish(
        auditEvent({
          module: 'payments',
          aggregateId: rejected.id,
          sequenceNumber: 2,
          record: proofRejectionAudit(rejected),
        }),
      );
      return rejected;
    });
  }

  /**
   * The order ended (rejected, cancelled or not delivered): a payment still pending failed, a
   * confirmed one is owed back. The payment is locked first, so a person's step at the same
   * moment goes before or after, never lost. Safe to rerun: a payment already moved is left as it is.
   */
  orderEnded(orderId: string, reason: ClosedReason): Promise<Payment | undefined> {
    return this.uow.run(async () => {
      const payment = await this.payments.lockForOrder(orderId);
      if (payment === undefined) return undefined;
      const status = statusAfterOrderEnded(payment);
      if (status === undefined) return undefined;
      return this.moveLocked(payment, { status, closedReason: reason });
    });
  }

  /** The order was delivered: a marketplace seller's cash on delivery was collected at the door. */
  orderDelivered(orderId: string, now = new Date()): Promise<Payment | undefined> {
    return this.uow.run(async () => {
      const payment = await this.payments.lockForOrder(orderId);
      if (payment === undefined || !confirmedByDelivery(payment)) return undefined;
      return this.moveLocked(payment, {
        status: 'confirmed',
        confirmedAt: now,
        confirmedBy: null,
        confirmedByKind: 'delivery',
      });
    });
  }

  private step(
    command: PaymentStepCommand,
    side: ReviewerSide,
    step: PaymentStep,
    columns: () => Omit<PaymentChange, 'status'>,
  ): Promise<Payment> {
    return this.uow.run(async () => {
      const payment = await this.load(command.orderId, side);
      if (payment.version !== command.version) throw new DomainError('common.version_conflict');
      refuse(stepRefusal(payment, step, side.kind));
      const status = stepTarget(payment, step);
      if (status === undefined) throw new Error(`Payment ${payment.id} passed the step rules`);
      const updated = await this.move(payment, { ...columns(), status });
      if (updated === undefined) throw new DomainError('common.version_conflict');
      if (step === 'confirm') await this.payments.acceptProofs(payment.id, side.userId);
      await this.events.publish(
        auditEvent({
          module: 'payments',
          aggregateId: updated.id,
          sequenceNumber: updated.version,
          record: paymentAudit(payment, updated),
        }),
      );
      return updated;
    });
  }

  /** Moves the payment at the version read and publishes the new status's event. */
  private async move(payment: Payment, change: PaymentChange): Promise<Payment | undefined> {
    const updated = await this.payments.update(payment.id, payment.status, payment.version, change);
    if (updated === undefined) return undefined;
    const type = PAYMENT_EVENTS[updated.status];
    if (type === undefined) throw new Error(`No event for payment status ${updated.status}`);
    await this.events.publish({
      type,
      aggregateType: 'payment',
      aggregateId: updated.id,
      sequenceNumber: updated.version,
      payload: paymentPayload(updated),
    });
    return updated;
  }

  /** A move on a payment the transaction locked, which no other change can have overtaken. */
  private async moveLocked(payment: Payment, change: PaymentChange): Promise<Payment> {
    const updated = await this.move(payment, change);
    if (updated === undefined) throw new Error(`Locked payment ${payment.id} changed underneath`);
    return updated;
  }

  private async load(orderId: string, side: PaymentSide): Promise<Payment> {
    const payment = await this.payments.forOrder(orderId);
    if (payment === undefined || !visibleTo(payment, side)) {
      throw new DomainError('common.not_found');
    }
    return payment;
  }
}

function refuse(refusal: Refusal | undefined): void {
  if (refusal === undefined) return;
  if (refusal.code === 'payments.invalid_status_transition') {
    throw new DomainError(refusal.code, refusal.params);
  }
  throw new DomainError(refusal.code);
}
