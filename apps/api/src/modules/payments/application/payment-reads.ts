import { DomainError } from '@vet/contracts';
import { type Payment, type PaymentProof, type PaymentSide, visibleTo } from '../domain/payment.js';
import type { PaymentFilter, PaymentsRepository, ProofStorage } from './ports.js';

export interface PaymentView {
  readonly payment: Payment;
  /** Oldest first. */
  readonly proofs: readonly PaymentProof[];
}

export interface PaymentPage {
  readonly items: readonly PaymentView[];
  /** The cursor of the next page, or null on the last one. */
  readonly nextCursor: string | null;
}

/**
 * Reading payments from each side: a buyer organization sees its orders' payments, a seller's
 * team the store's, and staff every payment at the payments desk. A payment that belongs to
 * another organization or seller answers 404, as if it did not exist.
 */
export class PaymentReads {
  constructor(
    private readonly payments: PaymentsRepository,
    private readonly storage: ProofStorage,
  ) {}

  /** The order's payment with its proofs. */
  async forOrder(orderId: string, side: PaymentSide): Promise<PaymentView> {
    const payment = await this.payments.forOrder(orderId);
    if (payment === undefined || !visibleTo(payment, side)) {
      throw new DomainError('common.not_found');
    }
    return this.viewOf(payment);
  }

  async viewOf(payment: Payment): Promise<PaymentView> {
    const proofs = await this.payments.proofsOf([payment.id]);
    return { payment, proofs: proofs.get(payment.id) ?? [] };
  }

  /** Newest first; a buyer's and a seller's lists keep to their own payments. */
  async list(query: PaymentFilter, side: PaymentSide): Promise<PaymentPage> {
    const filter: PaymentFilter = {
      ...query,
      ...(side.kind === 'buyer' ? { organizationId: side.organizationId } : {}),
      ...(side.kind === 'seller' ? { sellerId: side.sellerId } : {}),
    };
    const rows = await this.payments.list(filter);
    const payments = rows.slice(0, filter.limit);
    const proofs = await this.payments.proofsOf(payments.map((payment) => payment.id));
    const last = payments.at(-1);
    return {
      items: payments.map((payment) => ({ payment, proofs: proofs.get(payment.id) ?? [] })),
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }

  /** A short-lived link to a proof's file, for the buyer who sent it, the seller's team or staff. */
  async proofFile(
    orderId: string,
    proofId: string,
    side: PaymentSide,
  ): Promise<{ readonly url: string; readonly expiresAt: Date }> {
    const { proofs } = await this.forOrder(orderId, side);
    const proof = proofs.find((candidate) => candidate.id === proofId);
    if (proof === undefined || proof.storageKey === null) throw new DomainError('common.not_found');
    return this.storage.signedDownloadUrl(proof.storageKey);
  }
}
