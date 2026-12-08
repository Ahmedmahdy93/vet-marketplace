import { describe, expect, it } from 'vitest';
import {
  ACCESS_COOKIE,
  clearedSessionCookies,
  decodeClaims,
  isExpired,
  needsRenewal,
  newNonce,
  nonceCookie,
  REFRESH_COOKIE,
  RENEW_LEEWAY_MS,
  sessionCookies,
} from '../src/lib/auth/session';

const base64url = (value: string) => Buffer.from(value).toString('base64url');
const token = (payload: Record<string, unknown>) =>
  `${base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64url(JSON.stringify(payload))}.signature`;

const NOW = Date.parse('2026-12-08T10:00:00Z');

describe('decodeClaims', () => {
  it('reads who, which session, roles, language and expiry without verifying', () => {
    const claims = decodeClaims(
      token({ sub: 'user-1', sid: 'session-1', roles: ['ops'], lang: 'en', exp: NOW / 1000 + 900 }),
    );
    expect(claims).toEqual({
      userId: 'user-1',
      sessionId: 'session-1',
      roles: ['ops'],
      language: 'en',
      expiresAt: NOW + 900_000,
    });
  });

  it('fills in defaults for a token with only the required claims', () => {
    expect(decodeClaims(token({ sub: 'u', exp: 1 }))).toEqual({
      userId: 'u',
      sessionId: '',
      roles: [],
      language: 'ar',
      expiresAt: 1000,
    });
  });

  it('answers undefined for anything that is not a JWT with sub and exp', () => {
    expect(decodeClaims('')).toBeUndefined();
    expect(decodeClaims('not-a-token')).toBeUndefined();
    expect(decodeClaims('a.b.c')).toBeUndefined();
    expect(decodeClaims(`x.${base64url('[]')}.y`)).toBeUndefined();
    expect(decodeClaims(token({ sub: 'u' }))).toBeUndefined();
    expect(decodeClaims(token({ exp: 5 }))).toBeUndefined();
  });
});

describe('renewal', () => {
  it('renews a missing, unreadable, expired or soon-expiring token and keeps a fresh one', () => {
    const fresh = token({ sub: 'u', exp: (NOW + 10 * 60_000) / 1000 });
    const soon = token({ sub: 'u', exp: (NOW + RENEW_LEEWAY_MS / 2) / 1000 });
    const expired = token({ sub: 'u', exp: (NOW - 1000) / 1000 });
    expect(needsRenewal(undefined, NOW)).toBe(true);
    expect(needsRenewal('garbage', NOW)).toBe(true);
    expect(needsRenewal(expired, NOW)).toBe(true);
    expect(needsRenewal(soon, NOW)).toBe(true);
    expect(needsRenewal(fresh, NOW)).toBe(false);
    expect(isExpired(soon, NOW)).toBe(false);
    expect(isExpired(expired, NOW)).toBe(true);
  });
});

describe('session cookies', () => {
  const session = {
    accessToken: 'access',
    refreshToken: 'refresh',
    refreshTokenExpiresAt: '2027-01-07T10:00:00.000Z',
  };

  it('stores both tokens httpOnly for as long as the refresh token lives', () => {
    const cookies = sessionCookies(session, true);
    expect(cookies.map((c) => c.name)).toEqual([ACCESS_COOKIE, REFRESH_COOKIE]);
    expect(cookies.map((c) => c.value)).toEqual(['access', 'refresh']);
    for (const cookie of cookies) {
      expect(cookie.options).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        expires: new Date(session.refreshTokenExpiresAt),
      });
    }
  });

  it('is not marked Secure in development, where the site runs on plain http', () => {
    expect(sessionCookies(session, false).every((c) => !c.options.secure)).toBe(true);
  });

  it('clears both with an immediate expiry', () => {
    const cleared = clearedSessionCookies(true);
    expect(cleared.map((c) => c.name)).toEqual([ACCESS_COOKIE, REFRESH_COOKIE]);
    for (const cookie of cleared) {
      expect(cookie.value).toBe('');
      expect(cookie.options.maxAge).toBe(0);
    }
  });

  it('gives the social buttons a nonce the API accepts', () => {
    const nonce = newNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(newNonce()).not.toBe(nonce);
    const cookie = nonceCookie(nonce, true);
    expect(cookie.name).toBe('vet_nonce');
    expect(cookie.options.httpOnly).toBe(true);
    expect(cookie.options.maxAge).toBe(1800);
  });
});
