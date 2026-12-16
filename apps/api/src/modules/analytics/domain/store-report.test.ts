import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import { emptyDay, salesReport } from './store-report.js';

describe('salesReport', () => {
  it('fills every day of the period and sums the totals', () => {
    const report = salesReport({ from: '2026-12-14', to: '2026-12-16' }, [
      {
        day: '2026-12-15',
        orders: 2,
        gmv: Money.of('374.90'),
        closedOrders: 0,
        netSales: Money.zero(),
        commission: Money.zero(),
      },
      {
        day: '2026-12-16',
        orders: 1,
        gmv: Money.of('120.00'),
        closedOrders: 1,
        netSales: Money.of('374.90'),
        commission: Money.of('18.75'),
      },
    ]);
    expect(report.days.map((day) => day.day)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
    expect(report.days[0]).toEqual(emptyDay('2026-12-14'));
    expect(report.totals.orders).toBe(3);
    expect(report.totals.gmv.toJSON()).toBe('494.90');
    expect(report.totals.closedOrders).toBe(1);
    expect(report.totals.netSales.toJSON()).toBe('374.90');
    expect(report.totals.commission.toJSON()).toBe('18.75');
    // 494.90 / 3 = 164.9666…, to the piastre.
    expect(report.totals.averageOrderValue?.toJSON()).toBe('164.97');
  });

  it('has no average without orders', () => {
    const report = salesReport({ from: '2026-12-16', to: '2026-12-16' }, []);
    expect(report.totals.averageOrderValue).toBeNull();
    expect(report.days).toHaveLength(1);
  });
});
