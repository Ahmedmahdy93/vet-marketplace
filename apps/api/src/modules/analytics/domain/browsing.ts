import { scrubSearchTerm } from '@vet/analytics-events';
import { isbot } from 'isbot';
import { z } from 'zod';
import { addDays, cairoDay } from './report-period.js';

/**
 * The two counters that keep no personal data and so run before consent (architecture doc,
 * "Analytics"): product page views from the anonymous beacon, and searches from Search's
 * transient `search.SearchPerformed`.
 */

/** The transient event Search publishes for every query with words. */
export const SEARCH_PERFORMED = 'search.SearchPerformed';

/**
 * Whether a beacon comes from a person's browser: known crawlers, monitors and scripts are
 * dropped, and so is a request that names no browser at all.
 */
export function isCountedVisit(userAgent: string | undefined): boolean {
  if (userAgent === undefined || userAgent.trim() === '') return false;
  return !isbot(userAgent);
}

/**
 * Days whose counters a flush seals: today and the two before it in Cairo. A counter lives three
 * days in Redis, so nothing older can still be waiting.
 */
export const VIEW_COUNTER_DAYS = 3;

/** The Cairo days a flush at `now` seals, newest first. */
export function viewCounterDays(now: Date): string[] {
  const today = cairoDay(now);
  return Array.from({ length: VIEW_COUNTER_DAYS }, (_, back) => addDays(today, -back));
}

/** How many products one day's counter takes before it stops adding new ones (a flood of made-up ids). */
export const MAX_COUNTED_PRODUCTS = 100_000;

/** One sealed counter: the views of one Cairo day since the last flush, by product. */
export interface ViewBatch {
  readonly flushId: string;
  readonly day: string;
  readonly views: ReadonlyMap<string, number>;
}

/** What a flush added: products and views the read copy knows, and the views of ids it does not. */
export interface FlushResult {
  readonly products: number;
  readonly views: number;
  readonly droppedViews: number;
}

/** One search to count: the first page of a query with a term the scrub kept. */
export interface SearchCount {
  readonly day: string;
  readonly languageCode: string;
  readonly term: string;
  readonly zeroResults: boolean;
}

const searchPerformedSchema = z.object({
  term: z.string().nullable(),
  language: z.string().min(2).max(8),
  resultCount: z.int().min(0),
  page: z.int().min(1),
});

/**
 * The search an event counts as, or null: later pages of the same search, payloads that do not
 * parse and terms the scrub drops count nothing. The term is scrubbed again here, so a counter
 * never keeps more than the rules allow, whatever a publisher sent.
 */
export function searchCountOf(payload: unknown, occurredAt: Date): SearchCount | null {
  const parsed = searchPerformedSchema.safeParse(payload);
  if (!parsed.success || parsed.data.page !== 1) return null;
  const term = scrubSearchTerm(parsed.data.term);
  if (term === null) return null;
  return {
    day: cairoDay(occurredAt),
    languageCode: parsed.data.language,
    term,
    zeroResults: parsed.data.resultCount === 0,
  };
}
