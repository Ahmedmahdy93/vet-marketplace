import { Money, Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  cairoDay,
  cairoMonth,
  draftStatement,
  issuedPayload,
  monthHasEnded,
  monthToBill,
  nextMonth,
  previousMonth,
  type Statement,
} from './statement.js';

const sellerId = '0193a5c0-1111-7aaa-8bbb-000000000001';

function line(lineTotal: string, commissionAmount: string) {
  return { lineTotal: Money.of(lineTotal), commissionAmount: Money.of(commissionAmount) };
}

describe('Cairo months', () => {
  it('reads the month and the day in Cairo, winter and summer time alike', () => {
    // 22:30 UTC on 31 January is 00:30 on 1 February in Cairo (UTC+2).
    expect(cairoMonth(new Date('2027-01-31T22:30:00Z'))).toBe('2027-02');
    expect(cairoMonth(new Date('2027-01-31T21:59:59Z'))).toBe('2027-01');
    expect(cairoDay(new Date('2027-01-31T22:30:00Z'))).toBe('2027-02-01');
    // Summer time (UTC+3): 21:30 UTC on 30 June is 00:30 on 1 July.
    expect(cairoMonth(new Date('2027-06-30T21:30:00Z'))).toBe('2027-07');
    expect(cairoMonth(new Date('2027-06-30T20:59:59Z'))).toBe('2027-06');
  });

  it('steps between months across the year', () => {
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2027-10')).toBe('2027-09');
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-09')).toBe('2027-10');
    expect(() => previousMonth('2027-13')).toThrow();
  });

  it('bills a month only once it has ended in Cairo', () => {
    expect(monthHasEnded('2027-01', new Date('2027-01-31T21:59:59Z'))).toBe(false);
    expect(monthHasEnded('2027-01', new Date('2027-01-31T22:00:00Z'))).toBe(true);
    expect(monthHasEnded('2027-02', new Date('2027-01-31T22:00:00Z'))).toBe(false);
    expect(monthHasEnded('2026-11', new Date('2027-01-31T22:00:00Z'))).toBe(true);
  });

  it('runs on the 1st for the month that just ended', () => {
    // 03:00 on 1 February 2027 in Cairo.
    expect(monthToBill(new Date('2027-02-01T01:00:00Z'))).toBe('2027-01');
    expect(monthToBill(new Date('2027-01-01T01:00:00Z'))).toBe('2026-12');
  });

  it('counts days on the calendar', () => {
    expect(addDays('2027-02-01', 10)).toBe('2027-02-11');
    expect(addDays('2027-02-25', 10)).toBe('2027-03-07');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('draftStatement', () => {
  const base = {
    sellerId,
    sellerName: 'Nile Vet',
    month: '2027-01',
    // 03:00 on 1 February in Cairo.
    issuedAt: new Date('2027-02-01T01:00:00Z'),
    dueDays: 10,
    adjustments: [],
  };

  it("sums the lines' stored commission without rounding again, then adds VAT on it", () => {
    const statement = draftStatement({
      ...base,
      lines: [line('452.50', '22.63'), line('200.20', '10.01'), line('99.99', '0.00')],
      vatPercent: Percent.of('14'),
    });
    expect(statement.lineCount).toBe(3);
    expect(statement.salesTotal.toJSON()).toBe('752.69');
    expect(statement.commissionTotal.toJSON()).toBe('32.64');
    expect(statement.adjustmentsTotal.toJSON()).toBe('0.00');
    // 14% of 32.64 is 4.5696.
    expect(statement.vatAmount.toJSON()).toBe('4.57');
    expect(statement.totalDue.toJSON()).toBe('37.21');
    expect(statement.dueDate).toBe('2027-02-11');
    expect(statement.status).toBe('open');
  });

  it('rounds the VAT half away from zero', () => {
    // 14% of 10.25 is 1.435.
    const statement = draftStatement({
      ...base,
      lines: [line('205.00', '10.25')],
      vatPercent: Percent.of('14'),
    });
    expect(statement.vatAmount.toJSON()).toBe('1.44');
    expect(statement.totalDue.toJSON()).toBe('11.69');
  });

  it('charges no VAT while no rate is on record', () => {
    const statement = draftStatement({
      ...base,
      lines: [line('452.50', '22.63')],
      vatPercent: null,
    });
    expect(statement.vatPercent).toBeNull();
    expect(statement.vatAmount.isZero()).toBe(true);
    expect(statement.totalDue.toJSON()).toBe('22.63');
  });

  it('settles a month whose commission was nothing, as in the launch promotion', () => {
    const statement = draftStatement({
      ...base,
      lines: [line('452.50', '0.00'), line('100.00', '0.00')],
      vatPercent: Percent.of('14'),
    });
    expect(statement.salesTotal.toJSON()).toBe('552.50');
    expect(statement.totalDue.isZero()).toBe(true);
    expect(statement.status).toBe('settled');
  });

  it('counts the due date from the Cairo day of issue', () => {
    // 22:30 UTC on 31 January is already 1 February in Cairo.
    const statement = draftStatement({
      ...base,
      issuedAt: new Date('2027-01-31T22:30:00Z'),
      lines: [line('100.00', '5.00')],
      vatPercent: Percent.of('14'),
      dueDays: 15,
    });
    expect(statement.dueDate).toBe('2027-02-16');
  });

  it('takes the adjustments into the amount VAT is charged on', () => {
    // A claim's credit of 12.00 and a correction of 5.50 on 32.64 of commission.
    const statement = draftStatement({
      ...base,
      lines: [line('452.50', '22.63'), line('200.20', '10.01')],
      adjustments: [{ amount: Money.of('-12.00') }, { amount: Money.of('5.50') }],
      vatPercent: Percent.of('14'),
    });
    expect(statement.adjustmentsTotal.toJSON()).toBe('-6.50');
    // 14% of 26.14 is 3.6596.
    expect(statement.vatAmount.toJSON()).toBe('3.66');
    expect(statement.totalDue.toJSON()).toBe('29.80');
    expect(statement.carriedCredit.isZero()).toBe(true);
    expect(statement.status).toBe('open');
  });

  it('ends at zero when the credits pass the commission, and carries the rest', () => {
    const statement = draftStatement({
      ...base,
      lines: [line('100.00', '5.00')],
      adjustments: [{ amount: Money.of('-12.00') }],
      vatPercent: Percent.of('14'),
    });
    expect(statement.carriedCredit.toJSON()).toBe('7.00');
    // The credit of 12.00 and the 7.00 carried out of it.
    expect(statement.adjustmentsTotal.toJSON()).toBe('-5.00');
    expect(statement.vatAmount.isZero()).toBe(true);
    expect(statement.totalDue.isZero()).toBe(true);
    expect(statement.status).toBe('settled');

    // A month with no sales and only a credit is a statement too, which carries all of it.
    const empty = draftStatement({
      ...base,
      lines: [],
      adjustments: [{ amount: Money.of('-3.20') }],
      vatPercent: Percent.of('14'),
    });
    expect(empty.lineCount).toBe(0);
    expect(empty.carriedCredit.toJSON()).toBe('3.20');
    expect(empty.totalDue.isZero()).toBe(true);
  });
});

describe('issuedPayload', () => {
  it('carries ids, the store name, the month, the amounts as decimal strings and the lines billed', () => {
    const draft = draftStatement({
      sellerId,
      sellerName: 'Nile Vet',
      month: '2027-01',
      issuedAt: new Date('2027-02-01T01:00:00Z'),
      dueDays: 10,
      lines: [line('452.50', '22.63')],
      adjustments: [{ amount: Money.of('-1.25') }],
      vatPercent: Percent.of('14'),
    });
    const statement: Statement = {
      ...draft,
      id: '0193a5c0-1111-7aaa-8bbb-00000000000f',
      version: 1,
      paidTotal: Money.zero(),
      balance: draft.totalDue,
      overdueAt: null,
    };
    const adjustment = {
      id: '0193a5c0-1111-7aaa-8bbb-000000000010',
      kind: 'claim_refund',
      amount: Money.of('-1.25'),
      claimId: '0193a5c0-1111-7aaa-8bbb-000000000011',
    };
    const orderLineId = '0193a5c0-1111-7aaa-8bbb-000000000012';
    expect(issuedPayload(statement, [adjustment], [orderLineId])).toEqual({
      statementId: statement.id,
      sellerId,
      sellerName: 'Nile Vet',
      month: '2027-01',
      lineCount: 1,
      salesTotal: '452.50',
      commissionTotal: '22.63',
      adjustmentsTotal: '-1.25',
      vatPercent: '14.00',
      // 14% of 21.38 is 2.9932.
      vatAmount: '2.99',
      totalDue: '24.37',
      dueDate: '2027-02-11',
      status: 'open',
      issuedAt: '2027-02-01T01:00:00.000Z',
      adjustments: [
        {
          adjustmentId: adjustment.id,
          kind: 'claim_refund',
          amount: '-1.25',
          claimId: adjustment.claimId,
        },
      ],
      orderLineIds: [orderLineId],
    });
  });
});
