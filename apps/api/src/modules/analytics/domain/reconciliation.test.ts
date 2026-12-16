import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import { statementGaps, storeGaps } from './reconciliation.js';

const nile = '0193a5c0-1111-7aaa-8bbb-000000000001';
const delta = '0193a5c0-1111-7aaa-8bbb-000000000002';
const statementA = '0193a5c0-1111-7aaa-8bbb-00000000000a';
const statementB = '0193a5c0-1111-7aaa-8bbb-00000000000b';

const totals = (sellerId: string, orders: number, lines: string, commission: string) => ({
  sellerId,
  orders,
  linesTotal: Money.of(lines),
  commissionTotal: Money.of(commission),
});

describe('storeGaps', () => {
  it('finds nothing when every store agrees to the piastre', () => {
    expect(
      storeGaps(
        [totals(nile, 2, '374.90', '18.75'), totals(delta, 1, '120', '9.6')],
        [totals(delta, 1, '120.00000', '9.60'), totals(nile, 2, '374.9', '18.75')],
      ),
    ).toEqual({ checked: 2, gaps: [] });
  });

  it('lists every field that differs, and a store one side lacks as zero there', () => {
    expect(
      storeGaps(
        [totals(nile, 2, '374.90', '18.75'), totals(delta, 1, '120', '9.60')],
        [totals(nile, 1, '300.00', '15.00')],
      ),
    ).toEqual({
      checked: 2,
      gaps: [
        { sellerId: nile, field: 'orders', expected: '2', found: '1' },
        { sellerId: nile, field: 'linesTotal', expected: '374.90', found: '300.00' },
        { sellerId: nile, field: 'commissionTotal', expected: '18.75', found: '15.00' },
        { sellerId: delta, field: 'orders', expected: '1', found: '0' },
        { sellerId: delta, field: 'linesTotal', expected: '120.00', found: '0.00' },
        { sellerId: delta, field: 'commissionTotal', expected: '9.60', found: '0.00' },
      ],
    });
  });
});

describe('statementGaps', () => {
  const statement = (
    statementId: string,
    lineCount: number,
    commission: string,
    adjustments: string,
  ) => ({
    statementId,
    sellerId: nile,
    lineCount,
    commissionTotal: Money.of(commission),
    adjustmentsTotal: Money.of(adjustments),
  });

  it('compares each statement and names one that a side lacks', () => {
    expect(
      statementGaps(
        [statement(statementA, 2, '18.75', '-1.25'), statement(statementB, 1, '5.00', '0')],
        [statement(statementA, 1, '15.00', '-1.25')],
      ),
    ).toEqual({
      checked: 2,
      gaps: [
        { sellerId: nile, statementId: statementA, field: 'lineCount', expected: '2', found: '1' },
        {
          sellerId: nile,
          statementId: statementA,
          field: 'commissionTotal',
          expected: '18.75',
          found: '15.00',
        },
        {
          sellerId: nile,
          statementId: statementB,
          field: 'statement',
          expected: 'issued',
          found: 'none',
        },
      ],
    });
  });
});
