import { describe, expect, it } from 'vitest';
import {
  adjustmentFilterFrom,
  correctionBody,
  deskAdjustmentsPath,
  isPartlyPaid,
  reversalBody,
  reversible,
  settlementPaymentBody,
  statementFilterFrom,
  statementQuery,
  statementsHref,
} from '../src/lib/commission/forms';

const SELLER = '0193b0a0-1234-7abc-8def-0123456789ab';
const CURSOR = '0193b0a0-5678-7abc-9def-0123456789ab';
const PAYMENT = '0193b0a0-9abc-7abc-8def-0123456789ab';

describe('overdue statements', () => {
  it('reads the overdue filter only as true', () => {
    expect(statementFilterFrom({ overdue: 'true', status: 'open' })).toEqual({
      overdue: 'true',
      status: 'open',
    });
    expect(statementFilterFrom({ overdue: 'yes' })).toEqual({});
    expect(statementQuery({ overdue: 'true' })).toEqual({ overdue: 'true' });
  });

  it('shows what was paid once money came in, even when it settled the statement', () => {
    expect(isPartlyPaid({ paidTotal: '0.00' })).toBe(false);
    expect(isPartlyPaid({ paidTotal: '120.50' })).toBe(true);
  });
});

describe('adjustments', () => {
  it('lists every store under the statements', () => {
    expect(deskAdjustmentsPath()).toBe('/admin/statements/adjustments');
  });

  it('reads the kind, the state, the store and the cursor', () => {
    expect(
      adjustmentFilterFrom({
        kind: 'claim_refund',
        waiting: 'false',
        sellerId: SELLER.toUpperCase(),
        cursor: CURSOR,
      }),
    ).toEqual({ kind: 'claim_refund', waiting: 'false', sellerId: SELLER, cursor: CURSOR });
  });

  it('drops what the API would refuse', () => {
    expect(adjustmentFilterFrom({ kind: 'bonus', waiting: 'maybe', sellerId: 'x' })).toEqual({});
  });

  it('links the list with its filters', () => {
    expect(statementsHref(deskAdjustmentsPath(), { kind: 'correction', waiting: 'true' })).toBe(
      '/admin/statements/adjustments?kind=correction&waiting=true',
    );
  });
});

describe('correctionBody', () => {
  it('sends a credit or a charge as typed, without a plus sign', () => {
    expect(correctionBody(SELLER, { amount: ' -150.00 ', reason: ' Duplicate charge ' })).toEqual({
      sellerId: SELLER,
      amount: '-150.00',
      reason: 'Duplicate charge',
    });
    expect(correctionBody(SELLER, { amount: '+75.5', reason: 'Late fee' }).amount).toBe('75.5');
  });

  it('sends empty values for the API to name', () => {
    expect(correctionBody(SELLER, {})).toEqual({ sellerId: SELLER, amount: '', reason: '' });
  });
});

describe('settlementPaymentBody', () => {
  it('sends the amount, the method, the day and the version read', () => {
    expect(
      settlementPaymentBody(
        {
          amount: ' 500.00 ',
          method: 'bank_transfer',
          reference: ' TRX-991 ',
          receivedOn: '2026-12-15',
        },
        3,
      ),
    ).toEqual({
      version: 3,
      amount: '500.00',
      method: 'bank_transfer',
      reference: 'TRX-991',
      receivedOn: '2026-12-15',
    });
  });

  it('sends no reference as null', () => {
    expect(
      settlementPaymentBody(
        { amount: '10', method: 'cash', reference: ' ', receivedOn: '2026-12-15' },
        1,
      )?.reference,
    ).toBeNull();
  });

  it('answers nothing without a method the API knows', () => {
    expect(settlementPaymentBody({ amount: '10', receivedOn: '2026-12-15' }, 1)).toBeUndefined();
    expect(settlementPaymentBody({ amount: '10', method: 'cheque' }, 1)).toBeUndefined();
  });
});

describe('reversals', () => {
  it('offers to reverse a payment not reversed yet, never a reversal', () => {
    expect(reversible({ kind: 'payment', reversedBy: null })).toBe(true);
    expect(reversible({ kind: 'payment', reversedBy: PAYMENT })).toBe(false);
    expect(reversible({ kind: 'reversal', reversedBy: null })).toBe(false);
  });

  it('sends the trimmed reason with the version read', () => {
    expect(reversalBody(7, ' bounced ')).toEqual({ version: 7, reason: 'bounced' });
  });
});
