/**
 * Pure helpers for the commission screens (a seller's terms, set by admins) and the monthly
 * statements (staff and the store's team): paths, filters, Cairo days and months, and the bodies
 * of the commission forms. Nothing here touches Next.js, so the unit tests cover it.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';
import { sellerPath } from '@/lib/sellers/forms';

export type CommissionTerms = components['schemas']['CommissionTerms'];
export type CommissionAgreement = components['schemas']['CommissionAgreement'];
export type CommissionPromoPeriod = components['schemas']['CommissionPromoPeriod'];
export type Statement = components['schemas']['SettlementStatement'];
export type StatementDetail = components['schemas']['SettlementStatementDetail'];
export type StatementLine = components['schemas']['SettlementStatementLine'];

export const commissionPath = (sellerId: string): string => sellerPath(sellerId, '/commission');
export const deskStatementsPath = (): string => adminPath('/statements');
export const deskStatementPath = (statementId: string): string =>
  adminPath(`/statements/${statementId}`);

// Statements

export const STATEMENT_STATUSES = ['open', 'settled'] as const;
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];

const isStatementStatus = (value: string): value is StatementStatus =>
  (STATEMENT_STATUSES as readonly string[]).includes(value);

/** A percent the API takes: 0 to 100 with at most two decimals (for the inputs' `pattern`). */
export const PERCENT_PATTERN = '100(\\.00?)?|\\d{1,2}(\\.\\d{1,2})?';

/** A Cairo calendar month as the API writes it. */
export const MONTH_PATTERN = '\\d{4}-(0[1-9]|1[0-2])';
const MONTH = new RegExp(`^${MONTH_PATTERN}$`);
export const isMonth = (value: string): boolean => MONTH.test(value);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Query = Record<string, string | string[] | undefined>;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

export interface StatementFilter {
  readonly month?: string;
  readonly status?: StatementStatus;
  /** Staff: one store's statements. */
  readonly sellerId?: string;
  readonly cursor?: string;
}

export function statementFilterFrom(query: Query): StatementFilter {
  const month = first(query, 'month');
  const status = first(query, 'status');
  const sellerId = first(query, 'sellerId');
  const cursor = first(query, 'cursor');
  return {
    ...(isMonth(month) && { month }),
    ...(isStatementStatus(status) && { status }),
    ...(UUID.test(sellerId) && { sellerId: sellerId.toLowerCase() }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

/** A statements list at `path` with `filter` applied; `cursor` asks for the page after it. */
export function statementsHref(path: string, filter: StatementFilter, cursor?: string): string {
  const params = new URLSearchParams();
  const entries = { ...filter, cursor };
  for (const [key, value] of Object.entries(entries)) {
    if (typeof value === 'string' && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
}

/** The query the API takes: only what is set. */
export function statementQuery(filter: StatementFilter): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'string' && value !== '') query[key] = value;
  }
  return query;
}

/** A month the API wrote (yyyy-mm) as an instant the `month` date format reads (its 1st, UTC). */
export const monthDate = (month: string): Date => new Date(`${month}-01T00:00:00Z`);

const CAIRO = 'Africa/Cairo';

/** The Cairo calendar day of an instant, yyyy-mm-dd. */
export function cairoDay(at: Date): string {
  // en-CA writes dates as yyyy-mm-dd.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** The Cairo month before the one `now` falls in: the month the run issues, and the form's default. */
export function previousCairoMonth(now: Date): string {
  const [year = 0, month = 1] = cairoDay(now).split('-').map(Number);
  const previous = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  return `${String(previous.year)}-${String(previous.month).padStart(2, '0')}`;
}

/** Minutes Cairo is ahead of UTC at an instant: 120 in winter, 180 in summer time. */
function cairoOffsetMinutes(at: Date): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: CAIRO, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
  if (match === null) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** The instant a Cairo calendar day starts, as the API takes times (ISO 8601, UTC). */
export function cairoMidnight(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const utcMidnight = Date.UTC(year, month - 1, date);
  const guess = utcMidnight - cairoOffsetMinutes(new Date(utcMidnight)) * 60_000;
  // Near a change of clocks the offset at the guess decides.
  const instant = utcMidnight - cairoOffsetMinutes(new Date(guess)) * 60_000;
  return new Date(instant).toISOString();
}

/** The day after a Cairo calendar day, yyyy-mm-dd. */
export function nextDay(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

/** What the month's run form keeps: the month, and how many stores the API queued. */
export interface RunValues {
  month: string;
  sellers: string;
}

// Commission terms

interface NamedCategory {
  readonly id: string;
  readonly name: string;
}

/** Category names by id from the public tree: the top-level categories and their children. */
export function categoryNamesOf(
  tree: readonly (NamedCategory & { readonly children: readonly NamedCategory[] })[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const category of tree) {
    names.set(category.id, category.name);
    for (const child of category.children) names.set(child.id, child.name);
  }
  return names;
}

export type PeriodState = 'planned' | 'current' | 'ended';

/** Where a period stands at `now`: planned (starts later), in effect, or over (or withdrawn). */
export function periodState(
  period: { readonly startsAt: string; readonly endsAt: string | null },
  now: Date,
): PeriodState {
  const at = now.getTime();
  if (Date.parse(period.startsAt) > at) return 'planned';
  if (period.endsAt !== null && Date.parse(period.endsAt) <= at) return 'ended';
  return 'current';
}

/** A period that never took effect: withdrawn before it started (it ends where it starts). */
export const isWithdrawn = (period: {
  readonly startsAt: string;
  readonly endsAt: string | null;
}): boolean => period.endsAt !== null && Date.parse(period.endsAt) <= Date.parse(period.startsAt);

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export interface AgreementValues {
  categoryId: string;
  commissionPercent: string;
  startsOn: string;
  reason: string;
}

/**
 * When a period asked to start on a Cairo day starts: now for today or no day (the API takes "now"
 * when the time is left out), else that day's midnight. A day behind today keeps its midnight, so
 * the API refuses it as a start in the past rather than the form moving it.
 */
function startOf(startsOn: string, now: Date): { startsAt?: string } {
  if (!DAY.test(startsOn) || startsOn === cairoDay(now)) return {};
  return { startsAt: cairoMidnight(startsOn) };
}

/**
 * A new agreement: the percent for one category (and the ones under it) or for all, from a later
 * Cairo day's midnight or from now, with the reason the audit log keeps.
 */
export function agreementBody(
  values: Partial<AgreementValues>,
  now: Date,
): {
  categoryId: string | null;
  commissionPercent: string;
  startsAt?: string;
  reason: string | null;
} {
  const categoryId = values.categoryId?.trim() ?? '';
  const reason = values.reason?.trim() ?? '';
  return {
    categoryId: categoryId === '' ? null : categoryId,
    commissionPercent: values.commissionPercent?.trim() ?? '',
    ...startOf(values.startsOn?.trim() ?? '', now),
    reason: reason === '' ? null : reason,
  };
}

export interface PromoValues {
  commissionPercent: string;
  startsOn: string;
  lastDay: string;
  reason: string;
}

/**
 * A promo period: a percent (0% unless given) from a later Cairo day's midnight or from now,
 * through the last day given (it ends at the next midnight), replacing every agreement meanwhile.
 * Without a last day `endsAt` stays empty and the API names the field.
 */
export function promoBody(
  values: Partial<PromoValues>,
  now: Date,
): {
  commissionPercent?: string;
  startsAt?: string;
  endsAt: string;
  reason: string | null;
} {
  const percent = values.commissionPercent?.trim() ?? '';
  const lastDay = values.lastDay?.trim() ?? '';
  const reason = values.reason?.trim() ?? '';
  return {
    ...(percent !== '' && { commissionPercent: percent }),
    ...startOf(values.startsOn?.trim() ?? '', now),
    endsAt: DAY.test(lastDay) ? cairoMidnight(nextDay(lastDay)) : '',
    reason: reason === '' ? null : reason,
  };
}

/** The API names times (`/startsAt`, `/endsAt`); the forms ask for days. */
export const PERIOD_FIELD_NAMES: Readonly<Record<string, string>> = {
  startsAt: 'startsOn',
  endsAt: 'lastDay',
};

/** A form's field errors under the form's own names, the first message per field kept. */
export function renameFieldErrors(
  fields: Readonly<Record<string, string>>,
  names: Readonly<Record<string, string>>,
): Record<string, string> {
  const renamed: Record<string, string> = {};
  for (const [key, message] of Object.entries(fields)) renamed[names[key] ?? key] ??= message;
  return renamed;
}
