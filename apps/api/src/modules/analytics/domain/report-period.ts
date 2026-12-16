import { DomainError } from '@vet/contracts';

/** The longest period a report covers: a year and a day, so a leap year fits. */
export const MAX_REPORT_DAYS = 366;

/** A report without a period covers the last 30 Cairo days, today included. */
export const DEFAULT_REPORT_DAYS = 30;

/** Two Cairo calendar days, `yyyy-mm-dd`, both included. */
export interface ReportPeriod {
  readonly from: string;
  readonly to: string;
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

/** The calendar day `days` after `day` (before it when negative). */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Not a day: ${day}`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** How many days `from` to `to` covers, both included; 0 when `to` comes first. */
export function daysCovered(period: ReportPeriod): number {
  const from = Date.parse(`${period.from}T00:00:00Z`);
  const to = Date.parse(`${period.to}T00:00:00Z`);
  return to < from ? 0 : Math.round((to - from) / 86_400_000) + 1;
}

/**
 * The period a report covers: the days asked for, `to` defaulting to today and `from` to 30 days
 * up to `to`. 422 `analytics.invalid_period` when it starts after it ends or passes 366 days.
 */
export function reportPeriod(
  asked: { readonly from?: string | undefined; readonly to?: string | undefined },
  today: string,
): ReportPeriod {
  const to = asked.to ?? today;
  const from = asked.from ?? addDays(to, -(DEFAULT_REPORT_DAYS - 1));
  const period = { from, to };
  const days = daysCovered(period);
  if (days === 0 || days > MAX_REPORT_DAYS) {
    throw new DomainError('analytics.invalid_period', { maxDays: MAX_REPORT_DAYS });
  }
  return period;
}

/** Every day of the period, oldest first. */
export function daysOf(period: ReportPeriod): string[] {
  const days: string[] = [];
  for (let day = period.from; day <= period.to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The month before the Cairo month of `day`, `yyyy-mm`. */
export function monthBefore(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return month === 1
    ? `${String(year - 1).padStart(4, '0')}-12`
    : `${day.slice(0, 4)}-${String(month - 1).padStart(2, '0')}`;
}
