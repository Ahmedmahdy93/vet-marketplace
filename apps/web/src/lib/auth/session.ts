import { randomUrlSafe } from '@/lib/random';

/**
 * The signed-in state lives in two httpOnly cookies the browser never reads: the access token
 * (a 15-minute JWT the API issues) and the single-use refresh token. proxy.ts renews the pair
 * before a render when the access token is about to expire; actions store and clear them.
 */
export const ACCESS_COOKIE = 'vet_at';
export const REFRESH_COOKIE = 'vet_rt';
/** The nonce the sign-in page hands to Google and Apple; the API checks it in the ID token. */
export const NONCE_COOKIE = 'vet_nonce';

/** Renew this long before the access token expires, so a render never starts with a dead token. */
export const RENEW_LEEWAY_MS = 60_000;
const NONCE_TTL_SECONDS = 30 * 60;

export interface Claims {
  readonly userId: string;
  readonly sessionId: string;
  readonly roles: readonly string[];
  readonly language: string;
  /** Milliseconds since the epoch. */
  readonly expiresAt: number;
}

export interface SessionTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export interface CookieSpec {
  readonly name: string;
  readonly value: string;
  readonly options: {
    readonly httpOnly: boolean;
    readonly secure: boolean;
    readonly sameSite: 'lax';
    readonly path: string;
    readonly expires?: Date;
    readonly maxAge?: number;
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function decodePayload(token: string): Record<string, unknown> | undefined {
  const payload = token.split('.')[1];
  if (payload === undefined) return undefined;
  try {
    const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    );
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** The token's claims without verifying it: the API verifies; the web only needs to know who and until when. */
export function decodeClaims(token: string): Claims | undefined {
  const payload = decodePayload(token);
  if (payload === undefined || typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
    return undefined;
  }
  const roles = Array.isArray(payload.roles)
    ? payload.roles.filter((role): role is string => typeof role === 'string')
    : [];
  return {
    userId: payload.sub,
    sessionId: typeof payload.sid === 'string' ? payload.sid : '',
    roles,
    language: typeof payload.lang === 'string' ? payload.lang : 'ar',
    expiresAt: payload.exp * 1000,
  };
}

export const isExpired = (accessToken: string, now = Date.now()): boolean =>
  (decodeClaims(accessToken)?.expiresAt ?? 0) <= now;

/** Missing, unreadable or expiring within the leeway. */
export const needsRenewal = (accessToken: string | undefined, now = Date.now()): boolean =>
  accessToken === undefined || isExpired(accessToken, now + RENEW_LEEWAY_MS);

const base = (secure: boolean) => ({ httpOnly: true, secure, sameSite: 'lax', path: '/' }) as const;

/** Both cookies live as long as the refresh token; the access token inside is renewed in place. */
export function sessionCookies(session: SessionTokens, secure: boolean): CookieSpec[] {
  const expires = new Date(session.refreshTokenExpiresAt);
  return [
    { name: ACCESS_COOKIE, value: session.accessToken, options: { ...base(secure), expires } },
    { name: REFRESH_COOKIE, value: session.refreshToken, options: { ...base(secure), expires } },
  ];
}

export function clearedSessionCookies(secure: boolean): CookieSpec[] {
  return [ACCESS_COOKIE, REFRESH_COOKIE].map((name) => ({
    name,
    value: '',
    options: { ...base(secure), maxAge: 0 },
  }));
}

export const newNonce = (): string => randomUrlSafe(24);

export function nonceCookie(nonce: string, secure: boolean): CookieSpec {
  return {
    name: NONCE_COOKIE,
    value: nonce,
    options: { ...base(secure), maxAge: NONCE_TTL_SECONDS },
  };
}
