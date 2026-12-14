import createClient, { type Client, type Middleware } from 'openapi-fetch';
import type { Locale } from '@/i18n/routing';
import { fetchWithRetry, type RetryOptions } from './retry';
import type { paths } from './schema';

export type ApiClient = Client<paths>;

export interface ApiClientOptions extends RetryOptions {
  readonly baseUrl: string;
  /** The UI language: sent as `lang` on every request, so data matches the message files. */
  readonly lang: Locale;
  /** The signed-in user's access token, when there is one. */
  readonly accessToken?: string;
  /** Pseudonymous device id for consent records, when the call needs it. */
  readonly visitorId?: string;
  /**
   * The visitor's address when the call is made on their behalf: the API then applies its
   * per-address limits to the visitor, not to this server.
   */
  readonly forwardedFor?: string;
}

const PROBLEM_JSON = 'application/problem+json';

function languageMiddleware(lang: Locale): Middleware {
  return {
    onRequest({ request }) {
      const url = new URL(request.url);
      url.searchParams.set('lang', lang);
      const headers = new Headers(request.headers);
      headers.set('Accept-Language', lang);
      headers.set('Accept', `application/json, ${PROBLEM_JSON}`);
      headers.set('X-Platform', 'web');
      return new Request(url, { ...requestInit(request), headers });
    },
  };
}

function headerMiddleware(name: string, value: string): Middleware {
  return {
    onRequest({ request }) {
      const headers = new Headers(request.headers);
      headers.set(name, value);
      return new Request(request, { headers });
    },
  };
}

/** The fields `new Request(url, init)` needs to rebuild a request at another URL. */
function requestInit(request: Request): RequestInit & { duplex?: 'half' } {
  return {
    method: request.method,
    body: request.body,
    signal: request.signal,
    credentials: request.credentials,
    cache: request.cache,
    redirect: request.redirect,
    // A streamed body (which a Request always has) must say so, or Node's fetch refuses it.
    ...(request.body !== null && { duplex: 'half' }),
  };
}

/**
 * A typed client for the API (types generated from apps/api/openapi.json). Every call carries
 * the language, times out and retries as `fetchWithRetry` describes, and answers with
 * `{ data, error, response }`; `unwrap` from ./problem turns that into data or an ApiError.
 */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const client = createClient<paths>({
    baseUrl: options.baseUrl,
    fetch: fetchWithRetry(options),
  });
  client.use(languageMiddleware(options.lang));
  if (options.accessToken !== undefined) {
    client.use(headerMiddleware('Authorization', `Bearer ${options.accessToken}`));
  }
  if (options.visitorId !== undefined) {
    client.use(headerMiddleware('X-Visitor-Id', options.visitorId));
  }
  if (options.forwardedFor !== undefined) {
    client.use(headerMiddleware('X-Forwarded-For', options.forwardedFor));
  }
  return client;
}
