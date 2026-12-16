import { Money, type Percent } from '@vet/money';
import type { CommissionSource } from './period.js';

/**
 * Monthly settlement (architecture doc, "Monthly settlement"; spec, "Settlements"): a marketplace
 * seller collects the buyer's money itself, so once a month the platform issues it a statement of
 * the commission it owes, with VAT on that commission and a due date. A statement covers one Cairo
 * calendar month and takes the order lines that closed by the month's end (the closing job closes a
 * delivered order once its claim window passed) and were on no statement yet, so a line that
 * reached the module after its month's statement waits for the next one instead of being lost.
 */

/** A Cairo calendar month, `yyyy-mm`. */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonth(value: string): boolean {
  return MONTH_PATTERN.test(value);
}

/** The Cairo month `at` falls in. */
export function cairoMonth(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).format(at);
}

/** The Cairo calendar day `at` falls on, `yyyy-mm-dd`. */
export function cairoDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

function monthParts(month: string): { year: number; month: number } {
  if (!isMonth(month)) throw new Error(`Not a month: ${month}`);
  return { year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) };
}

function formatMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

/** The month before `month`: 2027-01 comes after 2026-12. */
export function previousMonth(month: string): string {
  const parts = monthParts(month);
  return parts.month === 1
    ? formatMonth(parts.year - 1, 12)
    : formatMonth(parts.year, parts.month - 1);
}

/** The month after `month`. */
export function nextMonth(month: string): string {
  const parts = monthParts(month);
  return parts.month === 12
    ? formatMonth(parts.year + 1, 1)
    : formatMonth(parts.year, parts.month + 1);
}

/** Whether `month` has ended in Cairo at `now`: only an ended month gets statements. */
export function monthHasEnded(month: string, now: Date): boolean {
  return month < cairoMonth(now);
}

/** The month the run on `now` bills: the Cairo month before the one `now` falls in. */
export function monthToBill(now: Date): string {
  return previousMonth(cairoMonth(now));
}

/** The calendar day `days` after `day`, both `yyyy-mm-dd`. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Not a day: ${day}`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The tax category of the platform's commission: a service at Egypt's standard VAT rate, taken
 * from Platform's dated rates on the day the statement is issued. The accountant is to confirm it.
 */
export const COMMISSION_TAX_CATEGORY = 'standard';

/** open: money is due; settled: nothing is, because nothing was or the payments cover it. */
export const STATEMENT_STATUSES = ['open', 'settled'] as const;
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];

export function isStatementStatus(value: string): value is StatementStatus {
  return (STATEMENT_STATUSES as readonly string[]).includes(value);
}

/** One order line of a closed order, as the order froze it; on no statement until one takes it. */
export interface StatementLine {
  readonly orderLineId: string;
  readonly orderId: string;
  /** The order's number, such as 1042-1. */
  readonly orderNumber: string;
  readonly sellerId: string;
  readonly productId: string;
  readonly quantity: number;
  /** The price charged per pack. */
  readonly unitPrice: Money;
  readonly lineTotal: Money;
  readonly commissionPercent: Percent;
  /** The commission on the line total, rounded to the piastre when the order was placed. */
  readonly commissionAmount: Money;
  readonly commissionSource: CommissionSource;
  readonly deliveredAt: Date;
  readonly closedAt: Date;
  /** The statement that billed the line; null while it waits for one. */
  readonly statementId: string | null;
}

export interface Statement {
  readonly id: string;
  readonly sellerId: string;
  /** The store name when the statement was issued. */
  readonly sellerName: string;
  /** The Cairo month it covers, `yyyy-mm`. */
  readonly month: string;
  readonly lineCount: number;
  /** What the seller sold on these lines. */
  readonly salesTotal: Money;
  readonly commissionTotal: Money;
  /** Claim refunds' commission credited back, staff corrections and credit carried in or out (signed). */
  readonly adjustmentsTotal: Money;
  /** The VAT percent of the issue day; null while no rate was on record, and the VAT is then zero. */
  readonly vatPercent: Percent | null;
  readonly vatAmount: Money;
  /** commission + adjustments + VAT, never below zero. */
  readonly totalDue: Money;
  /** `yyyy-mm-dd`. */
  readonly dueDate: string;
  readonly status: StatementStatus;
  readonly issuedAt: Date;
  /** 1 when issued; grows with each later change (payments, reversals, overdue): the sequence of its events. */
  readonly version: number;
  /** The payments recorded against it, less their reversals: summed from the rows, never stored. */
  readonly paidTotal: Money;
  /** What is still due: total due less the paid total. */
  readonly balance: Money;
  /** When the worker found it unpaid past its due date and the grace days; kept once it is paid. */
  readonly overdueAt: Date | null;
}

/** What `commission.SettlementIssued` tells about each adjustment a statement took. */
export interface AdjustmentFacts {
  readonly id: string;
  readonly kind: string;
  readonly amount: Money;
  readonly claimId: string | null;
}

export interface StatementDraft {
  readonly sellerId: string;
  readonly sellerName: string;
  readonly month: string;
  readonly lineCount: number;
  readonly salesTotal: Money;
  readonly commissionTotal: Money;
  readonly adjustmentsTotal: Money;
  readonly vatPercent: Percent | null;
  readonly vatAmount: Money;
  readonly totalDue: Money;
  readonly dueDate: string;
  readonly status: StatementStatus;
  readonly issuedAt: Date;
  /**
   * The credit the statement could not use (its credits passed its commission): it ends at zero
   * and carries this much to the next statement. Zero when nothing is carried.
   */
  readonly carriedCredit: Money;
}

export interface DraftInput {
  readonly sellerId: string;
  readonly sellerName: string;
  readonly month: string;
  readonly lines: readonly Pick<StatementLine, 'lineTotal' | 'commissionAmount'>[];
  /** The adjustments waiting for this statement, signed: credits are negative. */
  readonly adjustments: readonly { readonly amount: Money }[];
  readonly vatPercent: Percent | null;
  readonly issuedAt: Date;
  /** Platform's `settlementDueDays`. */
  readonly dueDays: number;
}

function sum(amounts: readonly Money[]): Money {
  return amounts.reduce((total, amount) => total.plus(amount), Money.zero());
}

/**
 * The statement of a seller's lines and waiting adjustments (architecture doc, "Money": statements
 * sum the stored line commissions without rounding again; totals are whole piastres). VAT is taken
 * once, on the commission and adjustments together, and rounded to the piastre half away from
 * zero; the due date is `dueDays` after the Cairo day of issue. Credits never take a statement
 * below zero: what they leave over is carried to the next statement (`carriedCredit`), as a
 * positive adjustment on this one and a negative one that waits.
 */
export function draftStatement(input: DraftInput): StatementDraft {
  const salesTotal = sum(input.lines.map((line) => line.lineTotal));
  const commissionTotal = sum(input.lines.map((line) => line.commissionAmount));
  const pending = sum(input.adjustments.map((adjustment) => adjustment.amount));
  const net = commissionTotal.plus(pending);
  const carriedCredit = net.isNegative() ? net.negated() : Money.zero();
  const adjustmentsTotal = pending.plus(carriedCredit);
  const taxable = commissionTotal.plus(adjustmentsTotal);
  const vatAmount =
    input.vatPercent === null ? Money.zero() : taxable.percent(input.vatPercent).round();
  const totalDue = taxable.plus(vatAmount);
  return {
    sellerId: input.sellerId,
    sellerName: input.sellerName,
    month: input.month,
    lineCount: input.lines.length,
    salesTotal,
    commissionTotal,
    adjustmentsTotal,
    vatPercent: input.vatPercent,
    vatAmount,
    totalDue,
    dueDate: addDays(cairoDay(input.issuedAt), input.dueDays),
    status: totalDue.gt(Money.zero()) ? 'open' : 'settled',
    issuedAt: input.issuedAt,
    carriedCredit,
  };
}

/**
 * The payload of `commission.SettlementIssued`: ids, the store name, the month, the amounts, each
 * adjustment it took (Analytics adds them to the commission of the closed lines) and the ids of
 * the order lines it billed (Analytics checks its line facts against them). The lines' amounts
 * stay in the module; readers fetch the statement.
 */
export function issuedPayload(
  statement: Statement,
  adjustments: readonly AdjustmentFacts[],
  orderLineIds: readonly string[],
): Record<string, unknown> {
  return {
    statementId: statement.id,
    sellerId: statement.sellerId,
    sellerName: statement.sellerName,
    month: statement.month,
    lineCount: statement.lineCount,
    salesTotal: statement.salesTotal.toJSON(),
    commissionTotal: statement.commissionTotal.toJSON(),
    adjustmentsTotal: statement.adjustmentsTotal.toJSON(),
    vatPercent: statement.vatPercent?.toJSON() ?? null,
    vatAmount: statement.vatAmount.toJSON(),
    totalDue: statement.totalDue.toJSON(),
    dueDate: statement.dueDate,
    status: statement.status,
    issuedAt: statement.issuedAt.toISOString(),
    adjustments: adjustments.map((adjustment) => ({
      adjustmentId: adjustment.id,
      kind: adjustment.kind,
      amount: adjustment.amount.toJSON(),
      claimId: adjustment.claimId,
    })),
    orderLineIds: [...orderLineIds],
  };
}
