import type { Money } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type {
  ClosedReason,
  ConfirmedByKind,
  InstapayAccount,
  Payment,
  PaymentMethod,
  PaymentProof,
  PaymentStatus,
} from '../domain/payment.js';

export interface NewPayment {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly checkoutId: string;
  readonly organizationId: string;
  readonly sellerId: string;
  readonly sellerIsPlatform: boolean;
  readonly method: PaymentMethod;
  readonly amount: Money;
  readonly instapayAddress: string | null;
}

/** The columns a status change sets besides the status; the rest stay as they are. */
export interface PaymentChange {
  readonly status: PaymentStatus;
  readonly confirmedAt?: Date;
  readonly confirmedBy?: string | null;
  readonly confirmedByKind?: ConfirmedByKind;
  readonly closedReason?: ClosedReason;
  readonly refundedAt?: Date;
  readonly refundedBy?: string;
  readonly refundReference?: string | null;
}

export interface NewProof {
  readonly paymentId: string;
  readonly reference: string | null;
  readonly file: {
    readonly storageKey: string;
    readonly contentType: string;
    readonly sizeBytes: number;
  } | null;
  readonly submittedBy: string;
}

export interface PaymentFilter {
  readonly status?: PaymentStatus | undefined;
  readonly method?: PaymentMethod | undefined;
  readonly sellerId?: string | undefined;
  readonly organizationId?: string | undefined;
  /** True for the platform store's payments only, false for marketplace sellers' only. */
  readonly ownStock?: boolean | undefined;
  /** Payments with a proof waiting for review. */
  readonly proofSubmitted?: boolean | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/** Payments and their proofs; a payment's money and order never change, only its status columns. */
export interface PaymentsRepository {
  insert(payment: NewPayment): Promise<Payment>;
  /** The order's newest payment. */
  forOrder(orderId: string): Promise<Payment | undefined>;
  /** The order's newest payment, locked until the transaction ends. */
  lockForOrder(orderId: string): Promise<Payment | undefined>;
  /**
   * Moves the payment only from `from` and only at `expectedVersion`, raising the version;
   * undefined when another change came first.
   */
  update(
    paymentId: string,
    from: PaymentStatus,
    expectedVersion: number,
    change: PaymentChange,
  ): Promise<Payment | undefined>;
  /** Newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: PaymentFilter): Promise<readonly Payment[]>;
  /** Undefined when the file's key is already on a proof. */
  insertProof(proof: NewProof): Promise<PaymentProof | undefined>;
  proofsOf(paymentIds: readonly string[]): Promise<ReadonlyMap<string, readonly PaymentProof[]>>;
  findProof(paymentId: string, proofId: string): Promise<PaymentProof | undefined>;
  /** Accepts every proof still waiting, when the payment is confirmed; answers them. */
  acceptProofs(paymentId: string, reviewedBy: string | null): Promise<readonly PaymentProof[]>;
  /** Rejects the proof while it waits; undefined when it no longer does. */
  rejectProof(
    paymentId: string,
    proofId: string,
    reviewedBy: string,
    reason: string,
  ): Promise<PaymentProof | undefined>;
}

/**
 * Where each seller takes InstaPay transfers: one row per seller once set, the address null while
 * InstaPay is off; the row stays so its version keeps counting the changes.
 */
export interface InstapayAccountsRepository {
  find(sellerId: string): Promise<InstapayAccount | undefined>;
  findMany(sellerIds: readonly string[]): Promise<ReadonlyMap<string, InstapayAccount>>;
  /** Inserts the seller's first row; undefined when it already has one. */
  insert(
    sellerId: string,
    address: string | null,
    updatedBy: string,
  ): Promise<InstapayAccount | undefined>;
  /** Replaces the address at `expectedVersion`; undefined when another change came first. */
  update(
    sellerId: string,
    address: string | null,
    expectedVersion: number,
    updatedBy: string,
  ): Promise<InstapayAccount | undefined>;
}

/** The uploads bucket (shared/storage), behind a port: proof files are private. */
export interface ProofStorage {
  head(
    key: string,
  ): Promise<{ readonly contentType: string | undefined; readonly sizeBytes: number } | undefined>;
  signedDownloadUrl(key: string): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}

/** Sellers' directory, bound to `SellerDirectory`: whether a seller exists, for the staff routes. */
export interface SellerSource {
  find(sellerId: string): Promise<{ readonly id: string } | undefined>;
}

/** Organizations' ownership check: 404 for a stranger, 403 for a member without the role. */
export interface OrganizationAccessPort {
  require(principal: Principal, organizationId: string, role?: 'owner'): Promise<unknown>;
}

/** Sellers' ownership check: 404 for a stranger, 403 for a member without the role. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string, role?: 'owner'): Promise<unknown>;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const PAYMENTS_REPOSITORY = Symbol('PaymentsRepository');
export const INSTAPAY_ACCOUNTS_REPOSITORY = Symbol('InstapayAccountsRepository');
export const PROOF_STORAGE = Symbol('ProofStorage');
export const SELLER_SOURCE = Symbol('SellerSource');
export const ORGANIZATION_ACCESS = Symbol('OrganizationAccessPort');
export const SELLER_ACCESS = Symbol('SellerAccessPort');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
