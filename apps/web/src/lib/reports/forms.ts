/**
 * Pure helpers for a store's sales reports: the period from the page's query (Cairo days, the
 * last 30 by default, at most 366 as the API allows), the presets above the report, and the
 * scale of the daily chart. Nothing here touches Next.js, so the unit tests cover it.
 */
import { Money } from '@vet/money';
import type { components } from '@/lib/api/schema';
import { SELLER_AREA_SECTIONS, sellerAreaPath } from '@/lib/seller/forms';
import { sellerPath } from '@/lib/sellers/forms';

export type SalesReport = components['schemas']['StoreSalesReport'];
export type SalesDay = SalesReport['days'][number];
export type TopProducts = components['schemas']['StoreTopProducts'];
export type TopProduct = TopProducts['products'][number];

/** The store's own reports, for its team. */
export const myReportsPath = (sellerId: string): string =>
  sellerAreaPath(sellerId, SELLER_AREA_SECTIONS.reports);

/** A store's reports, for staff. */
export const deskReportsPath = (sellerId: string): string => sellerPath(sellerId, '/reports');

/** A report without a period covers the last 30 Cairo days, today included. */
export const DEFAULT_REPORT_DAYS = 30;

/** The longest period the API reports on: a year and a day, so a leap year fits. */
export const MAX_REPORT_DAYS = 366;

/** The ranges offered above the report, in days up to today. */
export const PRESET_DAYS = [7, 30, 90, 365] as const;

/** How many products the report ranks. */
export const TOP_PRODUCTS = 10;

export interface ReportPeriod {
  readonly from: string;
  readonly to: string;
}

type Query = Record<string, string | string[] | undefined>;

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

/** A real calendar day, yyyy-mm-dd (not 2027-02-30). */
const isDay = (value: string): boolean =>
  DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** The calendar day `days` after `day` (before it when negative). */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** How many days a period covers, both ends included. */
export const daysCovered = (period: ReportPeriod): number =>
  Math.round(
    (Date.parse(`${period.to}T00:00:00Z`) - Date.parse(`${period.from}T00:00:00Z`)) / 86_400_000,
  ) + 1;

/** The last `days` Cairo days, today included. */
export const presetPeriod = (days: number, today: string): ReportPeriod => ({
  from: addDays(today, -(days - 1)),
  to: today,
});

/**
 * The period a report page shows, from `?from=&to=`: `to` defaults to today and never passes it,
 * `from` defaults to 30 days up to `to`; days given the wrong way round are swapped, and a period
 * longer than the API allows keeps its last 366 days. The page never asks the API for a period it
 * would refuse.
 */
export function reportPeriodFrom(query: Query, today: string): ReportPeriod {
  const askedTo = first(query, 'to');
  const askedFrom = first(query, 'from');
  let to = isDay(askedTo) && askedTo <= today ? askedTo : today;
  let from = isDay(askedFrom) ? askedFrom : addDays(to, -(DEFAULT_REPORT_DAYS - 1));
  if (from > to) [from, to] = [to, from > today ? today : from];
  if (daysCovered({ from, to }) > MAX_REPORT_DAYS) from = addDays(to, -(MAX_REPORT_DAYS - 1));
  return { from, to };
}

/** The report at `path` for a period. */
export const reportHref = (path: string, period: ReportPeriod): string =>
  `${path}?${new URLSearchParams({ from: period.from, to: period.to }).toString()}`;

/** Whether the page shows one of the presets, so the preset reads as chosen. */
export const isPresetPeriod = (period: ReportPeriod, days: number, today: string): boolean => {
  const preset = presetPeriod(days, today);
  return preset.from === period.from && preset.to === period.to;
};

// The daily chart

export interface ChartScale {
  /** The top of the axis, in pounds: a round number at or above the largest day. */
  readonly top: number;
  /** Axis ticks from 0 to `top`, in pounds. */
  readonly ticks: readonly number[];
}

const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

/**
 * Round ticks for amounts up to `largest` (a Money string): about four steps of 1, 2, 2.5 or 5
 * times a power of ten. The amounts become numbers only to place marks and write axis labels;
 * every figure people read keeps its exact decimal.
 */
export function chartScale(largest: string, steps = 4): ChartScale {
  const pounds = Number(Money.of(largest).toMinorUnits()) / 100;
  if (!(pounds > 0)) return { top: 1, ticks: [0] };
  const raw = pounds / steps;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (NICE_STEPS.find((nice) => nice * magnitude >= raw) ?? 10) * magnitude;
  const top = Math.ceil(pounds / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let tick = 0; tick <= top + step / 2; tick += step) ticks.push(Number(tick.toPrecision(12)));
  return { top, ticks };
}

/** Where an amount sits on the axis, from 0 (the baseline) to 1 (the top). */
export const heightOf = (amount: string, scale: ChartScale): number =>
  Math.min(Number(Money.of(amount).toMinorUnits()) / 100 / scale.top, 1);

/** The largest amount among the days, or 0. */
export function largestOf(amounts: readonly string[]): string {
  let largest = Money.zero();
  for (const amount of amounts) {
    const money = Money.of(amount);
    if (money.gt(largest)) largest = money;
  }
  return largest.toJSON();
}

/**
 * The days the time axis names: the first, the last and up to three evenly between, so labels
 * never crowd whatever the period's length.
 */
export function axisDays(count: number, labels = 5): number[] {
  if (count <= 0) return [];
  if (count <= labels) return Array.from({ length: count }, (_, index) => index);
  const picked = new Set<number>();
  for (let at = 0; at < labels; at += 1) picked.add(Math.round((at * (count - 1)) / (labels - 1)));
  return [...picked].sort((a, b) => a - b);
}
