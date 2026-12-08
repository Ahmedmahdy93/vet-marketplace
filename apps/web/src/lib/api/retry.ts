/**
 * The fetch the API client uses: every request times out, and requests that are safe to repeat
 * (GET, HEAD, OPTIONS, or anything carrying an Idempotency-Key) are retried on network failures,
 * 429, 502, 503, 504 and a busy idempotency key, honouring Retry-After. See the architecture
 * doc, "Web app".
 */
export interface RetryOptions {
  readonly fetch?: typeof fetch;
  /** Per attempt. */
  readonly timeoutMs?: number;
  /** Retries after the first attempt, for retryable requests. */
  readonly retries?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_RETRIES = 2;
const BASE_DELAY_MS = 300;
const MAX_DELAY_MS = 10_000;
export const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 502, 503, 504]);
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
const KEY_IN_USE_CODE = 'common.idempotency_key_in_use';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Seconds or an HTTP date, capped; the exponential backoff with jitter otherwise. */
export function retryDelayMs(retryAfter: string | null, attempt: number, now = Date.now()): number {
  if (retryAfter !== null) {
    const seconds = /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : (Date.parse(retryAfter) - now) / 1000;
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds, 0) * 1000, MAX_DELAY_MS);
  }
  return Math.min(BASE_DELAY_MS * 2 ** (attempt - 1) + Math.random() * 100, MAX_DELAY_MS);
}

async function keyInUse(response: Response): Promise<boolean> {
  if (response.status !== 409) return false;
  try {
    const body: unknown = await response.clone().json();
    return (
      typeof body === 'object' && body !== null && 'code' in body && body.code === KEY_IN_USE_CODE
    );
  } catch {
    return false;
  }
}

export function fetchWithRetry(options: RetryOptions = {}): typeof fetch {
  const baseFetch = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const sleep = options.sleep ?? wait;

  return async (input, init) => {
    const request = new Request(input, init);
    const repeatable = SAFE_METHODS.has(request.method) || request.headers.has('Idempotency-Key');
    const attempts = repeatable ? retries + 1 : 1;

    for (let attempt = 1; ; attempt++) {
      let response: Response | undefined;
      let failure: unknown;
      try {
        // A clone is sent each time, so the body of `request` stays readable for the next attempt.
        response = await baseFetch(request.clone(), {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
        });
      } catch (error) {
        if (request.signal.aborted) throw error;
        failure = error;
      }

      const retryable =
        response === undefined ||
        RETRYABLE_STATUSES.has(response.status) ||
        (request.headers.has('Idempotency-Key') && (await keyInUse(response)));
      if (!retryable || attempt >= attempts) {
        if (response) return response;
        throw failure;
      }
      await sleep(retryDelayMs(response?.headers.get('Retry-After') ?? null, attempt));
    }
  };
}
