import { Money, type Percent } from '@vet/money';
import type { AuditRecord } from '../../../shared/events/audit.js';
import { commissionOn } from './period.js';
import { addDays, type Statement } from './statement.js';

/**
 * Settling a statement (architecture doc, "Monthly settlement"; spec, "Settlements"): what a
 * statement takes besides its lines (adjustments), the money staff record against it (payments
 * and reversals of mistyped ones) and when it counts as overdue, which suspends the store.
 */

/**
 * claim_refund: the commission on what a store refunded for a closed claim, credited back;
 * correction: an amount staff set, with their reason; carried_credit: a credit a statement could
 * not use, carried out of it (positive) and into the next one (negative).
 */
export const ADJUSTMENT_KINDS = ['claim_refund', 'correction', 'carried_credit'] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];

export function isAdjustmentKind(value: string): value is AdjustmentKind {
  return (ADJUSTMENT_KINDS as readonly string[]).includes(value);
}

/** The claim a `claim_refund` adjustment credits, as the statement explains it. */
export interface ClaimCredit {
  readonly claimId: string;
  readonly claimNumber: string;
  readonly orderNumber: string;
  /** What the store refunded the buyer. */
  readonly refundAmount: Money;
  /** The commission percent the order line froze, credited back on the refund. */
  readonly commissionPercent: Percent;
}

export interface Adjustment {
  readonly id: string;
  readonly sellerId: string;
  readonly kind: AdjustmentKind;
  /** Signed, whole piastres: a credit to the store is negative. */
  readonly amount: Money;
  /** Staff's words for a correction. */
  readonly reason: string | null;
  readonly claim: ClaimCredit | null;
  /** For credit carried in: the statement it was carried out of. */
  readonly carriedFromStatementId: string | null;
  /** The staff member who set a correction. */
  readonly recordedBy: string | null;
  /** When it was recorded: the statement of that month, or a later one, takes it. */
  readonly recordedAt: Date;
  /** The statement that took it; null while it waits. */
  readonly statementId: string | null;
}

/** The money staff record against a statement: payments in, and reversals of mistyped ones. */
export const PAYMENT_KINDS = ['payment', 'reversal'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export function isPaymentKind(value: string): value is PaymentKind {
  return (PAYMENT_KINDS as readonly string[]).includes(value);
}

/** How a store pays the platform: an InstaPay transfer, a bank transfer or cash handed over. */
export const PAYMENT_METHODS = ['instapay', 'bank_transfer', 'cash'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

export const MAX_REFERENCE_LENGTH = 120;

export interface SettlementPayment {
  readonly id: string;
  readonly statementId: string;
  readonly sellerId: string;
  readonly kind: PaymentKind;
  /** A payment is positive, a reversal negative. */
  readonly amount: Money;
  /** A payment's method; null for a reversal. */
  readonly method: PaymentMethod | null;
  /** The transfer's number or a receipt's, when staff have one. */
  readonly reference: string | null;
  /** The Cairo day the money arrived, `yyyy-mm-dd`; null for a reversal. */
  readonly receivedOn: string | null;
  /** The payment a reversal takes back. */
  readonly reversesPaymentId: string | null;
  /** Why a reversal was needed. */
  readonly reason: string | null;
  readonly recordedBy: string;
  readonly createdAt: Date;
}

/** A seller's settlement standing: how many of its statements are overdue, numbered by version. */
export interface Standing {
  readonly sellerId: string;
  readonly overdueCount: number;
  /** Grows each time the count changes: the sequence Sellers applies its copy by. */
  readonly version: number;
}

/** Whether an amount is a whole number of piastres. */
export function isWholePiastres(amount: Money): boolean {
  return amount.eq(amount.round());
}

/**
 * The credit a refund earns the store back: the commission the order took on that much, at the
 * percent it froze, rounded like the order's own commission (`commissionOn`), negative. Undefined
 * when that is nothing, as under the launch promotion.
 */
export function claimCreditOn(refundAmount: Money, percent: Percent): Money | undefined {
  const commission = commissionOn(refundAmount, percent);
  return commission.isZero() ? undefined : commission.negated();
}

/** Why a correction amount is refused: not whole piastres, or nothing at all. */
export function correctionRefusal(amount: Money): 'commission.invalid_amount' | undefined {
  return amount.isZero() || !isWholePiastres(amount) ? 'commission.invalid_amount' : undefined;
}

export type PaymentRefusal =
  | { readonly code: 'commission.statement_settled' }
  | { readonly code: 'commission.invalid_amount' }
  | {
      readonly code: 'commission.payment_too_large';
      readonly params: { readonly balance: string };
    };

/**
 * What a payment against a statement may not be: anything on a statement that owes nothing
 * (409), an amount that is not a positive number of whole piastres, or more than the balance
 * (422; a store that paid too much is paid back outside the platform, never kept as a credit).
 */
export function paymentRefusal(statement: Statement, amount: Money): PaymentRefusal | undefined {
  if (!statement.balance.gt(Money.zero())) return { code: 'commission.statement_settled' };
  if (!amount.gt(Money.zero()) || !isWholePiastres(amount)) {
    return { code: 'commission.invalid_amount' };
  }
  if (amount.gt(statement.balance)) {
    return {
      code: 'commission.payment_too_large',
      params: { balance: statement.balance.toJSON() },
    };
  }
  return undefined;
}

/** A statement's status once its balance is what it is: open while money is due. */
export function statusForBalance(balance: Money): 'open' | 'settled' {
  return balance.gt(Money.zero()) ? 'open' : 'settled';
}

/**
 * The first Cairo day an unpaid statement counts as overdue: the day after its due date and the
 * platform's `settlementGraceDays` (architecture doc: unpaid after the due date plus the grace
 * period).
 */
export function overdueFrom(dueDate: string, graceDays: number): string {
  return addDays(dueDate, graceDays + 1);
}

/** Whether a statement still owing money is past its grace on the Cairo day `today`. */
export function isPastGrace(statement: Statement, today: string, graceDays: number): boolean {
  return statement.status === 'open' && today >= overdueFrom(statement.dueDate, graceDays);
}

/** Whether a statement counts as overdue now: found so and still owing money. */
export function isOverdue(statement: Statement): boolean {
  return statement.status === 'open' && statement.overdueAt !== null;
}

/** What every settlement event says about the statement and the store's standing. */
function statementFacts(statement: Statement, standing: Standing): Record<string, unknown> {
  return {
    statementId: statement.id,
    sellerId: statement.sellerId,
    sellerName: statement.sellerName,
    month: statement.month,
    totalDue: statement.totalDue.toJSON(),
    paidTotal: statement.paidTotal.toJSON(),
    balance: statement.balance.toJSON(),
    dueDate: statement.dueDate,
    status: statement.status,
    overdue: isOverdue(statement),
    overdueCount: standing.overdueCount,
    standingVersion: standing.version,
  };
}

/** The payload of `commission.SettlementPaymentRecorded`, for a payment or a reversal. */
export function paymentRecordedPayload(
  statement: Statement,
  payment: SettlementPayment,
  standing: Standing,
): Record<string, unknown> {
  return {
    ...statementFacts(statement, standing),
    paymentId: payment.id,
    kind: payment.kind,
    amount: payment.amount.toJSON(),
    method: payment.method,
    receivedOn: payment.receivedOn,
    reversesPaymentId: payment.reversesPaymentId,
    reason: payment.reason,
  };
}

/** The payload of `commission.SettlementOverdue`. */
export function overduePayload(statement: Statement, standing: Standing): Record<string, unknown> {
  return {
    ...statementFacts(statement, standing),
    overdueAt: statement.overdueAt?.toISOString() ?? null,
  };
}

function balanceFields(statement: Statement): Record<string, unknown> {
  return {
    paidTotal: statement.paidTotal.toJSON(),
    balance: statement.balance.toJSON(),
    status: statement.status,
  };
}

/** The audit entry of a payment or a reversal: the statement's balance before and after. */
export function paymentAudit(
  before: Statement,
  after: Statement,
  payment: SettlementPayment,
): AuditRecord {
  return {
    action:
      payment.kind === 'payment' ? 'settlement.payment_recorded' : 'settlement.payment_reversed',
    entityType: 'commission.settlement_statement',
    entityId: after.id,
    changedFields:
      before.status === after.status
        ? ['paidTotal', 'balance']
        : ['paidTotal', 'balance', 'status'],
    before: balanceFields(before),
    after: {
      ...balanceFields(after),
      paymentId: payment.id,
      amount: payment.amount.toJSON(),
      ...(payment.method === null ? {} : { method: payment.method }),
      ...(payment.reference === null ? {} : { reference: payment.reference }),
      ...(payment.receivedOn === null ? {} : { receivedOn: payment.receivedOn }),
      ...(payment.reason === null ? {} : { reason: payment.reason }),
    },
  };
}

/** The audit entry of the worker finding a statement unpaid past its grace. */
export function overdueAudit(statement: Statement): AuditRecord {
  return {
    action: 'settlement.overdue',
    entityType: 'commission.settlement_statement',
    entityId: statement.id,
    changedFields: ['overdueAt'],
    before: { overdueAt: null },
    after: {
      overdueAt: statement.overdueAt?.toISOString() ?? null,
      balance: statement.balance.toJSON(),
      dueDate: statement.dueDate,
    },
  };
}

/** The audit entry of a correction staff set. */
export function correctionAudit(adjustment: Adjustment): AuditRecord {
  return {
    action: 'adjustment.recorded',
    entityType: 'commission.statement_adjustment',
    entityId: adjustment.id,
    changedFields: ['amount'],
    before: null,
    after: {
      sellerId: adjustment.sellerId,
      kind: adjustment.kind,
      amount: adjustment.amount.toJSON(),
      reason: adjustment.reason,
    },
  };
}
