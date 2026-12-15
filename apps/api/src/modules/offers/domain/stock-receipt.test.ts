import { DomainError } from '@vet/contracts';
import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import { averageCostAfter, costOf, stockAfterReceipt } from './stock-receipt.js';

const shelf = (onHand: number, averageCost: string | null) => ({
  onHand,
  reserved: 0,
  averageCost: averageCost === null ? null : Money.of(averageCost),
  lowStockThreshold: 0,
});

describe('averageCostAfter', () => {
  it('takes the receipt cost as the cost of everything when none was known', () => {
    expect(averageCostAfter(shelf(10, null), 5, Money.of('12')).toJSON()).toBe('12.00');
    expect(averageCostAfter(shelf(0, null), 5, Money.of('12')).toJSON()).toBe('12.00');
  });

  it('weights the held packs and the received ones by their counts', () => {
    // 4 packs at 10 and 6 packs at 12: 112 / 10.
    expect(averageCostAfter(shelf(4, '10'), 6, Money.of('12')).toJSON()).toBe('11.20');
    // An empty shelf with a known cost takes the new cost whole.
    expect(averageCostAfter(shelf(0, '10'), 6, Money.of('12')).toJSON()).toBe('12.00');
  });

  it('keeps five decimals, half away from zero', () => {
    // 1 pack at 10 and 2 packs at 10.50: 31 / 3.
    expect(averageCostAfter(shelf(1, '10'), 2, Money.of('10.5')).toJSON()).toBe('10.33333');
    expect(averageCostAfter(shelf(2, '10'), 1, Money.of('10.5')).toJSON()).toBe('10.16667');
  });
});

describe('stockAfterReceipt', () => {
  it('adds the packs and the cost, touching nothing else', () => {
    const before = { ...shelf(4, '10'), reserved: 3, lowStockThreshold: 2 };
    const after = stockAfterReceipt(before, 6, Money.of('12'));
    expect(after).toMatchObject({ onHand: 10, reserved: 3, lowStockThreshold: 2 });
    expect(after.averageCost.toJSON()).toBe('11.20');
    expect(before.onHand).toBe(4);
  });
});

describe('costOf', () => {
  it('takes pounds with at most two decimals, zero included', () => {
    expect(costOf('0').toJSON()).toBe('0.00');
    expect(costOf('95.5').toJSON()).toBe('95.50');
  });

  it('refuses negative costs, more than two decimals and anything that is not a number', () => {
    for (const raw of ['-1', '1.005', 'abc', '']) {
      let thrown: unknown;
      try {
        costOf(raw);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(DomainError);
      expect((thrown as DomainError).code).toBe('offers.invalid_cost');
      expect((thrown as DomainError).errors).toEqual([
        { pointer: '/unitCost', code: 'offers.invalid_cost' },
      ]);
    }
  });
});
