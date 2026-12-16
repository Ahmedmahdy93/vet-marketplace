import { DomainError } from '@vet/contracts';
import type { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  type PaymentMethod,
  type PaymentRefusal,
  paymentAudit,
  paymentRecordedPayload,
  paymentRefusal,
  type SettlementPayment,
  statusForBalance,
} from '../domain/settlement.js';
import { cairoDay, type Statement } from '../domain/statement.js';
import type {
  EventPublisher,
  PaymentsRepository,
  StandingsRepository,
  StatementsRepository,
} from './ports.js';

export interface PaymentInput {
  /** The statement's version as the caller read it. */
  readonly version: number;
  readonly amount: Money;
  readonly method: PaymentMethod;
  readonly reference: string | null;
  /** The Cairo day the money arrived, `yyyy-mm-dd`. */
  readonly receivedOn: string;
}

export interface ReversalInput {
  readonly version: number;
  readonly reason: string;
}

function refusalError(refusal: PaymentRefusal): DomainError {
  return refusal.code === 'commission.payment_too_large'
    ? new DomainError(refusal.code, refusal.params)
    : new DomainError(refusal.code);
}

/**
 * The money a store pays the platform against its statements (architecture doc, "Core tables":
 * settlement_payments; "Amount paid" is the sum of the rows). Staff record each payment as it
 * arrives and reverse one that was typed wrong; nothing is ever changed or deleted. A statement
 * whose balance reaches zero is settled, and one a reversal leaves owing again is open again.
 * Each step counts the store's overdue statements again and publishes
 * `commission.SettlementPaymentRecorded` with that count, which Sellers reinstates a store by.
 */
export class SettlementPayments {
  constructor(
    private readonly statements: StatementsRepository,
    private readonly payments: PaymentsRepository,
    private readonly standings: StandingsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /**
   * Records a payment against the statement at the version read. 404 `common.not_found`, 409
   * `common.version_conflict`, 409 `commission.statement_settled`, 422
   * `commission.invalid_amount`, `commission.payment_too_large` or `commission.invalid_received_on`.
   */
  async record(
    statementId: string,
    input: PaymentInput,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Statement> {
    if (input.receivedOn > cairoDay(now)) throw new DomainError('commission.invalid_received_on');
    return this.uow.run(async () => {
      const before = await this.statements.lock(statementId);
      if (before === undefined) throw new DomainError('common.not_found');
      if (before.version !== input.version) throw new DomainError('common.version_conflict');
      const refusal = paymentRefusal(before, input.amount);
      if (refusal !== undefined) throw refusalError(refusal);
      const payment = await this.payments.insert({
        statementId: before.id,
        sellerId: before.sellerId,
        kind: 'payment',
        amount: input.amount,
        method: input.method,
        reference: input.reference,
        receivedOn: input.receivedOn,
        reversesPaymentId: null,
        reason: null,
        recordedBy: actorUserId,
      });
      if (payment === undefined) throw new Error(`Payment on ${before.id} was not recorded`);
      return this.apply(before, payment);
    });
  }

  /**
   * Reverses a payment of the statement that was typed wrong: a negative row that names it, with
   * staff's reason. 404 `common.not_found` for another statement's payment, 409
   * `common.version_conflict`, 409 `commission.payment_not_reversible` for a reversal, 409
   * `commission.payment_already_reversed`.
   */
  async reverse(
    statementId: string,
    paymentId: string,
    input: ReversalInput,
    actorUserId: string,
  ): Promise<Statement> {
    return this.uow.run(async () => {
      const before = await this.statements.lock(statementId);
      if (before === undefined) throw new DomainError('common.not_found');
      const target = await this.payments.find(paymentId);
      if (target?.statementId !== before.id) throw new DomainError('common.not_found');
      if (before.version !== input.version) throw new DomainError('common.version_conflict');
      if (target.kind !== 'payment') throw new DomainError('commission.payment_not_reversible');
      const reversal = await this.payments.insert({
        statementId: before.id,
        sellerId: before.sellerId,
        kind: 'reversal',
        amount: target.amount.negated(),
        method: null,
        reference: null,
        receivedOn: null,
        reversesPaymentId: target.id,
        reason: input.reason,
        recordedBy: actorUserId,
      });
      if (reversal === undefined) throw new DomainError('commission.payment_already_reversed');
      return this.apply(before, reversal);
    });
  }

  /** The statement after the row: its status for the new balance, the standing, the event and the audit entry. */
  private async apply(before: Statement, payment: SettlementPayment): Promise<Statement> {
    const after = await this.statements.update(before.id, before.version, {
      status: statusForBalance(before.balance.minus(payment.amount)),
    });
    if (after === undefined) throw new DomainError('common.version_conflict');
    const standing = await this.standings.recount(after.sellerId);
    await this.events.publish({
      type: 'commission.SettlementPaymentRecorded',
      aggregateType: 'settlement_statement',
      aggregateId: after.id,
      sequenceNumber: after.version,
      payload: paymentRecordedPayload(after, payment, standing),
    });
    await this.events.publish(
      auditEvent({
        module: 'commission',
        aggregateId: after.id,
        sequenceNumber: after.version,
        record: paymentAudit(before, after, payment),
      }),
    );
    return after;
  }
}
