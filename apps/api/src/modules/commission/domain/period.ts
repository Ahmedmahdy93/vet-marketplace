import { DomainError } from '@vet/contracts';
import type { Money, Percent } from '@vet/money';

/** What set a percent: a promo period, an agreement, or the platform default when the seller has neither. */
export const COMMISSION_SOURCE_KINDS = ['promo', 'agreement', 'default'] as const;
export type CommissionSourceKind = (typeof COMMISSION_SOURCE_KINDS)[number];

export interface CommissionSource {
  readonly kind: CommissionSourceKind;
  /** The row that set the percent; null for the platform default. */
  readonly id: string | null;
}

/** The percent in effect and where it came from: what an order line snapshots so a statement can explain it. */
export interface CommissionRate {
  readonly percent: Percent;
  readonly source: CommissionSource;
}

/** A span of time in which one percent applies (architecture doc, "Commission history"). */
export interface CommissionPeriod {
  readonly id: string;
  readonly sellerId: string;
  readonly commissionPercent: Percent;
  readonly startsAt: Date;
  /** null: open-ended. Equal to `startsAt`: withdrawn before it ever applied. */
  readonly endsAt: Date | null;
  readonly reason: string | null;
  readonly createdAt: Date;
  /** The admin who added it; null when approving the seller added it. */
  readonly createdBy: string | null;
  /** The admin who ended it before its time; null otherwise. */
  readonly updatedBy: string | null;
  /** 1 when added, plus one for every time its end moved: the sequence of its audit events. */
  readonly version: number;
}

/** The percent for one seller: for one category and the categories under it, or, with `categoryId` null, for all of them. */
export interface Agreement extends CommissionPeriod {
  readonly categoryId: string | null;
}

/** A time in which one percent replaces every agreement of the seller: the launch promotion. */
export interface PromoPeriod extends CommissionPeriod {
  readonly endsAt: Date;
}

export const MAX_REASON_LENGTH = 500;

/** A start this little in the past still means "now": the caller's clock against the database's. */
export const START_TOLERANCE_MS = 60_000;

/** Whether the period is in effect at `at`: from its start, up to but not including its end. */
export function covers(period: CommissionPeriod, at: Date): boolean {
  return period.startsAt <= at && (period.endsAt === null || at < period.endsAt);
}

/** Ended where it started: never applied. */
export function isWithdrawn(period: CommissionPeriod): boolean {
  return period.endsAt !== null && period.endsAt.getTime() === period.startsAt.getTime();
}

/** Over at `now`, or withdrawn: nothing about it may change any more. */
export function hasEnded(period: CommissionPeriod, now: Date): boolean {
  return isWithdrawn(period) || (period.endsAt !== null && period.endsAt <= now);
}

export interface RateQuery {
  readonly promos: readonly PromoPeriod[];
  readonly agreements: readonly Agreement[];
  /** The product's category first, then its parent, up to the root; empty for a product whose category is unknown. */
  readonly categoryChain: readonly string[];
  readonly at: Date;
  /** The platform's default commission, for a seller with no agreement in effect. */
  readonly fallback: Percent;
}

/**
 * The first percent in effect at `at` (architecture doc, "Commission history"): the seller's promo
 * period, then its agreement for the product's category, for the nearest category above it, for
 * all categories, and otherwise the platform default.
 */
export function rateInEffect(query: RateQuery): CommissionRate {
  const promo = query.promos.find((period) => covers(period, query.at));
  if (promo !== undefined) {
    return { percent: promo.commissionPercent, source: { kind: 'promo', id: promo.id } };
  }
  const live = query.agreements.filter((agreement) => covers(agreement, query.at));
  for (const categoryId of query.categoryChain) {
    const agreement = live.find((candidate) => candidate.categoryId === categoryId);
    if (agreement !== undefined) {
      return {
        percent: agreement.commissionPercent,
        source: { kind: 'agreement', id: agreement.id },
      };
    }
  }
  const all = live.find((candidate) => candidate.categoryId === null);
  if (all !== undefined) {
    return { percent: all.commissionPercent, source: { kind: 'agreement', id: all.id } };
  }
  return { percent: query.fallback, source: { kind: 'default', id: null } };
}

/** The commission on a line total, rounded to the piastre (architecture doc, "Rounding"): statements sum these without rounding again. */
export function commissionOn(lineTotal: Money, percent: Percent): Money {
  return lineTotal.percent(percent).round();
}

/** `months` calendar months after `start`, the day clamped to the month's length: 31 January plus one month is the last day of February. */
export function monthsAfter(start: Date, months: number): Date {
  const end = new Date(start.getTime());
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

/**
 * When a period asked to start at `requested` starts: now when nothing was asked or the request is
 * within the tolerance of now, the requested time when it lies ahead, and 422
 * `commission.start_in_past` otherwise, since history is never rewritten.
 */
export function resolveStart(requested: Date | null, now: Date): Date {
  if (requested === null || requested.getTime() === now.getTime()) return now;
  if (requested > now) return requested;
  if (now.getTime() - requested.getTime() <= START_TOLERANCE_MS) return now;
  throw new DomainError('commission.start_in_past');
}

/**
 * Where a new period from `from` leaves an existing one of the same key: ended where the new one
 * starts, withdrawn when it had not begun by then, untouched (undefined) when it was over already.
 */
export function endFor(existing: CommissionPeriod, from: Date): Date | undefined {
  if (existing.endsAt !== null && existing.endsAt <= from) return undefined;
  return existing.startsAt >= from ? existing.startsAt : from;
}
