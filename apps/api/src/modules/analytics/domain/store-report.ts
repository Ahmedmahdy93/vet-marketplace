import { Money } from '@vet/money';
import { daysOf, type ReportPeriod } from './report-period.js';

/**
 * A store's sales report (architecture doc, "Analytics": sellers see their own sales and top
 * products, from the same views as the owner, filtered to their store). Placed orders count on the
 * day they were placed, with their lines' total (GMV, no delivery fees); closed orders count on
 * the day they closed, with their lines' total (net sales) and the commission stored on them.
 */
export interface DaySales {
  /** A Cairo calendar day, `yyyy-mm-dd`. */
  readonly day: string;
  readonly orders: number;
  readonly gmv: Money;
  readonly closedOrders: number;
  readonly netSales: Money;
  readonly commission: Money;
}

export interface SalesTotals {
  readonly orders: number;
  readonly gmv: Money;
  /** GMV over the orders placed, to the piastre; null without orders. */
  readonly averageOrderValue: Money | null;
  readonly closedOrders: number;
  readonly netSales: Money;
  readonly commission: Money;
}

export interface SalesReport {
  readonly period: ReportPeriod;
  readonly totals: SalesTotals;
  /** Every day of the period, oldest first; a day without orders has zeros. */
  readonly days: readonly DaySales[];
}

/** One product's sales in a period, under the product a merged duplicate went into. */
export interface ProductSales {
  readonly productId: string;
  readonly orders: number;
  readonly quantity: number;
  readonly gmv: Money;
}

export function emptyDay(day: string): DaySales {
  return {
    day,
    orders: 0,
    gmv: Money.zero(),
    closedOrders: 0,
    netSales: Money.zero(),
    commission: Money.zero(),
  };
}

/** The report from the days that had sales: every day of the period, and the totals. */
export function salesReport(period: ReportPeriod, rows: readonly DaySales[]): SalesReport {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const days = daysOf(period).map((day) => byDay.get(day) ?? emptyDay(day));
  const sum = days.reduce(
    (total, day) => ({
      orders: total.orders + day.orders,
      gmv: total.gmv.plus(day.gmv),
      closedOrders: total.closedOrders + day.closedOrders,
      netSales: total.netSales.plus(day.netSales),
      commission: total.commission.plus(day.commission),
    }),
    {
      orders: 0,
      gmv: Money.zero(),
      closedOrders: 0,
      netSales: Money.zero(),
      commission: Money.zero(),
    },
  );
  return {
    period,
    totals: {
      ...sum,
      averageOrderValue: sum.orders === 0 ? null : sum.gmv.dividedBy(BigInt(sum.orders)).round(),
    },
    days,
  };
}

/** The most a top-products report lists. */
export const MAX_TOP_PRODUCTS = 50;
export const DEFAULT_TOP_PRODUCTS = 10;
