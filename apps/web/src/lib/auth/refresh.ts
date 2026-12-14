import { createApiClient } from '@/lib/api/client';
import type { SessionTokens } from './session';

export type RefreshOutcome =
  | { readonly kind: 'renewed'; readonly session: SessionTokens }
  /** The API refused the token: the session ended, or the token was already used. */
  | { readonly kind: 'expired' }
  /** No usable answer (network, 5xx, 429): keep what we have and try again later. */
  | { readonly kind: 'unavailable' };

export interface RefresherOptions {
  readonly baseUrl: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

const ENDED_STATUSES = new Set([400, 401, 403, 404, 422]);

async function refresh(
  options: RefresherOptions,
  refreshToken: string,
  forwardedFor: string | undefined,
): Promise<RefreshOutcome> {
  const api = createApiClient({
    baseUrl: options.baseUrl,
    lang: 'ar',
    retries: 0,
    timeoutMs: options.timeoutMs ?? 5_000,
    ...(options.fetch && { fetch: options.fetch }),
    ...(forwardedFor !== undefined && { forwardedFor }),
  });
  try {
    const { data, response } = await api.POST('/v1/auth/refresh', { body: { refreshToken } });
    if (data) return { kind: 'renewed', session: data };
    return ENDED_STATUSES.has(response.status) ? { kind: 'expired' } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/**
 * Trades a refresh token for a new pair, once per token however many requests ask at the same
 * time (a refresh token works once; parallel page loads of one browser would otherwise race).
 * The visitor's address, when known, goes along so the API's sign-in limit counts the visitor.
 */
export function createSessionRefresher(options: RefresherOptions) {
  const inflight = new Map<string, Promise<RefreshOutcome>>();
  return (refreshToken: string, forwardedFor?: string): Promise<RefreshOutcome> => {
    const pending = inflight.get(refreshToken);
    if (pending) return pending;
    const run = refresh(options, refreshToken, forwardedFor).finally(() =>
      inflight.delete(refreshToken),
    );
    inflight.set(refreshToken, run);
    return run;
  };
}
