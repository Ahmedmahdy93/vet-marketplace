/**
 * Rules of the archive, `analytics.domain_events` (architecture doc, "Analytics").
 *
 * How the projector retries an archived event it could not project (architecture doc, "External
 * providers and jobs": outbox consumers get 10 attempts, exponential from 5 s, up to about 40
 * min). After the last attempt the event waits, with its error, for a replay; Sentry hears of it.
 */
export const MAX_ATTEMPTS = 10;

/** Seconds before the try after the first failure; each failure doubles the wait. */
export const RETRY_BASE_SECONDS = 5;

/** The longest wait between two tries: 30 minutes. */
export const RETRY_CAP_SECONDS = 30 * 60;

/** Seconds to wait after a failure, given how many tries failed before it. */
export function retryDelaySeconds(failedBefore: number): number {
  return Math.min(RETRY_BASE_SECONDS * 2 ** failedBefore, RETRY_CAP_SECONDS);
}

/** An error as the archive keeps it: its name and message, at most 2,000 characters. */
export function describeError(error: unknown): string {
  const text =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : `Non-error thrown: ${String(error)}`;
  return text.length > 2000 ? `${text.slice(0, 1999)}…` : text;
}

/** Projected events are kept 25 months (architecture doc, "Privacy and consent": retention). */
export const RETENTION_MONTHS = 25;

/** The moment before which projected events are deleted: 25 months before `now`. */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  return cutoff;
}

/**
 * Keys of the words people type into an event (reasons, notes, descriptions, messages). No
 * projection reads them and they may hold a name or a phone number, so the archive never keeps
 * them, at any depth (an audit entry's before and after included); codes such as `closedReason`
 * stay.
 */
export const FREE_TEXT_KEYS: ReadonlySet<string> = new Set([
  'reason',
  'note',
  'notes',
  'sellerNote',
  'resolutionNote',
  'disputeReason',
  'rejectionReason',
  'blockedReason',
  'description',
  'message',
]);

/** `value` without the free text of `FREE_TEXT_KEYS`, as the archive stores a payload. */
export function withoutFreeText(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutFreeText);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !FREE_TEXT_KEYS.has(key))
      .map(([key, inner]) => [key, withoutFreeText(inner)]),
  );
}
