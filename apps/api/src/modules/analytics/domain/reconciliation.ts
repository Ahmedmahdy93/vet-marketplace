import { Money } from '@vet/money';

/**
 * The nightly check (architecture doc, "Analytics": a nightly job checks daily totals against
 * Orders and monthly commission against statements, alerting Sentry on any gap). Orders and
 * Commission own the numbers; Analytics' facts must agree with them to the piastre.
 */
export const CHECK_KINDS = ['placed_orders', 'closed_orders', 'statements'] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

/** One store's orders placed, or closed, on one Cairo day. */
export interface StoreTotals {
  readonly sellerId: string;
  readonly orders: number;
  readonly linesTotal: Money;
  readonly commissionTotal: Money;
}

/** What one statement billed: its lines' count and commission, and the adjustments it took. */
export interface StatementTotals {
  readonly statementId: string;
  readonly sellerId: string;
  readonly lineCount: number;
  readonly commissionTotal: Money;
  readonly adjustmentsTotal: Money;
}

/** A number the facts got wrong: what the owning module says, and what Analytics found. */
export interface Gap {
  readonly sellerId: string;
  readonly statementId?: string;
  readonly field: string;
  readonly expected: string;
  readonly found: string;
}

/** What one check compared and the gaps it found, as `analytics.reconciliation_runs` keeps it. */
export interface CheckResult {
  readonly checkKind: CheckKind;
  /** A Cairo day `yyyy-mm-dd`, or a month `yyyy-mm` for statements. */
  readonly period: string;
  /** Stores, or statements, compared. */
  readonly checked: number;
  readonly gaps: readonly Gap[];
}

const NO_ORDERS = (sellerId: string): StoreTotals => ({
  sellerId,
  orders: 0,
  linesTotal: Money.zero(),
  commissionTotal: Money.zero(),
});

/** Every store either side knows, compared field by field; a store missing on one side counts as zero there. */
export function storeGaps(
  expected: readonly StoreTotals[],
  found: readonly StoreTotals[],
): { readonly checked: number; readonly gaps: Gap[] } {
  const ours = new Map(found.map((totals) => [totals.sellerId, totals]));
  const theirs = new Map(expected.map((totals) => [totals.sellerId, totals]));
  const sellerIds = [...new Set([...theirs.keys(), ...ours.keys()])].sort();
  const gaps: Gap[] = [];
  for (const sellerId of sellerIds) {
    const want = theirs.get(sellerId) ?? NO_ORDERS(sellerId);
    const have = ours.get(sellerId) ?? NO_ORDERS(sellerId);
    if (want.orders !== have.orders) {
      gaps.push({
        sellerId,
        field: 'orders',
        expected: String(want.orders),
        found: String(have.orders),
      });
    }
    if (!want.linesTotal.eq(have.linesTotal)) {
      gaps.push(moneyGap(sellerId, 'linesTotal', want.linesTotal, have.linesTotal));
    }
    if (!want.commissionTotal.eq(have.commissionTotal)) {
      gaps.push(moneyGap(sellerId, 'commissionTotal', want.commissionTotal, have.commissionTotal));
    }
  }
  return { checked: sellerIds.length, gaps };
}

/** Every statement either side knows, compared field by field; a statement missing on one side is one gap. */
export function statementGaps(
  expected: readonly StatementTotals[],
  found: readonly StatementTotals[],
): { readonly checked: number; readonly gaps: Gap[] } {
  const ours = new Map(found.map((totals) => [totals.statementId, totals]));
  const theirs = new Map(expected.map((totals) => [totals.statementId, totals]));
  const statementIds = [...new Set([...theirs.keys(), ...ours.keys()])].sort();
  const gaps: Gap[] = [];
  for (const statementId of statementIds) {
    const want = theirs.get(statementId);
    const have = ours.get(statementId);
    if (want === undefined || have === undefined) {
      const known = want ?? have;
      if (known === undefined) continue;
      gaps.push({
        sellerId: known.sellerId,
        statementId,
        field: 'statement',
        expected: want === undefined ? 'none' : 'issued',
        found: have === undefined ? 'none' : 'issued',
      });
      continue;
    }
    const sellerId = want.sellerId;
    if (want.lineCount !== have.lineCount) {
      gaps.push({
        sellerId,
        statementId,
        field: 'lineCount',
        expected: String(want.lineCount),
        found: String(have.lineCount),
      });
    }
    if (!want.commissionTotal.eq(have.commissionTotal)) {
      gaps.push({
        ...moneyGap(sellerId, 'commissionTotal', want.commissionTotal, have.commissionTotal),
        statementId,
      });
    }
    if (!want.adjustmentsTotal.eq(have.adjustmentsTotal)) {
      gaps.push({
        ...moneyGap(sellerId, 'adjustmentsTotal', want.adjustmentsTotal, have.adjustmentsTotal),
        statementId,
      });
    }
  }
  return { checked: statementIds.length, gaps };
}

function moneyGap(sellerId: string, field: string, expected: Money, found: Money): Gap {
  return { sellerId, field, expected: expected.toJSON(), found: found.toJSON() };
}
