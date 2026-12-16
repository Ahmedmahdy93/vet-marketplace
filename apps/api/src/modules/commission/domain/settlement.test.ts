import { Money, Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  claimCreditOn,
  correctionRefusal,
  isOverdue,
  isPastGrace,
  overdueFrom,
  paymentAudit,
  paymentRefusal,
  type SettlementPayment,
  statusForBalance,
} from './settlement.js';
import type { Statement } from './statement.js';

const sellerId = '0193a5c0-1111-7aaa-8bbb-000000000001';
const statementId = '0193a5c0-2222-7aaa-8bbb-000000000002';

function statement(fields: Partial<Statement> = {}): Statement {
  const totalDue = fields.totalDue ?? Money.of('114.00');
  const paidTotal = fields.paidTotal ?? Money.zero();
  return {
    id: statementId,
    sellerId,
    sellerName: 'Nile Vet',
    month: '2027-01',
    lineCount: 2,
    salesTotal: Money.of('2000.00'),
    commissionTotal: Money.of('100.00'),
    adjustmentsTotal: Money.zero(),
    vatPercent: Percent.of('14.00'),
    vatAmount: Money.of('14.00'),
    dueDate: '2027-02-11',
    status: 'open',
    issuedAt: new Date('2027-02-01T01:00:00Z'),
    version: 1,
    overdueAt: null,
    ...fields,
    totalDue,
    paidTotal,
    balance: totalDue.minus(paidTotal),
  };
}

describe('claim credits', () => {
  it('credits back the commission the order took on the refund, rounded like the order', () => {
    expect(claimCreditOn(Money.of('180.00'), Percent.of('5.00'))?.toJSON()).toBe('-9.00');
    // 5% of 33.33 is 1.6665: half a piastre and more rounds up, as the order's own commission did.
    expect(claimCreditOn(Money.of('33.33'), Percent.of('5.00'))?.toJSON()).toBe('-1.67');
  });

  it('credits nothing when the order took no commission', () => {
    expect(claimCreditOn(Money.of('180.00'), Percent.zero())).toBeUndefined();
    expect(claimCreditOn(Money.of('0.05'), Percent.of('5.00'))).toBeUndefined();
  });
});

describe('corrections', () => {
  it('takes whole piastres of either sign, never zero', () => {
    expect(correctionRefusal(Money.of('-25.50'))).toBeUndefined();
    expect(correctionRefusal(Money.of('10.00'))).toBeUndefined();
    expect(correctionRefusal(Money.zero())).toBe('commission.invalid_amount');
    expect(correctionRefusal(Money.of('1.005'))).toBe('commission.invalid_amount');
  });
});

describe('payments', () => {
  it('takes a positive amount in whole piastres up to the balance', () => {
    const open = statement({ paidTotal: Money.of('100.00') });
    expect(paymentRefusal(open, Money.of('14.00'))).toBeUndefined();
    expect(paymentRefusal(open, Money.of('14.01'))).toEqual({
      code: 'commission.payment_too_large',
      params: { balance: '14.00' },
    });
    expect(paymentRefusal(open, Money.zero())).toEqual({ code: 'commission.invalid_amount' });
    expect(paymentRefusal(open, Money.of('-1.00'))).toEqual({ code: 'commission.invalid_amount' });
    expect(paymentRefusal(open, Money.of('0.001'))).toEqual({ code: 'commission.invalid_amount' });
  });

  it('records nothing against a statement that owes nothing', () => {
    expect(paymentRefusal(statement({ totalDue: Money.zero() }), Money.of('1.00'))).toEqual({
      code: 'commission.statement_settled',
    });
    expect(paymentRefusal(statement({ paidTotal: Money.of('114.00') }), Money.of('1.00'))).toEqual({
      code: 'commission.statement_settled',
    });
  });

  it('settles a statement once nothing is left to pay', () => {
    expect(statusForBalance(Money.of('0.01'))).toBe('open');
    expect(statusForBalance(Money.zero())).toBe('settled');
  });

  it('audits the balance before and after, with the payment', () => {
    const before = statement();
    const after = statement({ paidTotal: Money.of('114.00'), status: 'settled', version: 2 });
    const payment: SettlementPayment = {
      id: '0193a5c0-3333-7aaa-8bbb-000000000003',
      statementId,
      sellerId,
      kind: 'payment',
      amount: Money.of('114.00'),
      method: 'bank_transfer',
      reference: 'TRX-1',
      receivedOn: '2027-02-10',
      reversesPaymentId: null,
      reason: null,
      recordedBy: '0193a5c0-4444-7aaa-8bbb-000000000004',
      createdAt: new Date('2027-02-10T09:00:00Z'),
    };
    expect(paymentAudit(before, after, payment)).toEqual({
      action: 'settlement.payment_recorded',
      entityType: 'commission.settlement_statement',
      entityId: statementId,
      changedFields: ['paidTotal', 'balance', 'status'],
      before: { paidTotal: '0.00', balance: '114.00', status: 'open' },
      after: {
        paidTotal: '114.00',
        balance: '0.00',
        status: 'settled',
        paymentId: payment.id,
        amount: '114.00',
        method: 'bank_transfer',
        reference: 'TRX-1',
        receivedOn: '2027-02-10',
      },
    });
  });
});

describe('overdue statements', () => {
  it('counts a statement overdue from the day after its due date and the grace days', () => {
    expect(overdueFrom('2027-02-11', 0)).toBe('2027-02-12');
    expect(overdueFrom('2027-02-11', 7)).toBe('2027-02-19');
    const open = statement();
    expect(isPastGrace(open, '2027-02-18', 7)).toBe(false);
    expect(isPastGrace(open, '2027-02-19', 7)).toBe(true);
    expect(isPastGrace(statement({ status: 'settled' }), '2027-03-01', 7)).toBe(false);
  });

  it('is overdue while it owes money after the worker found it so', () => {
    const found = new Date('2027-02-19T01:30:00Z');
    expect(isOverdue(statement({ overdueAt: found }))).toBe(true);
    expect(isOverdue(statement({ overdueAt: found, status: 'settled' }))).toBe(false);
    expect(isOverdue(statement())).toBe(false);
  });
});
