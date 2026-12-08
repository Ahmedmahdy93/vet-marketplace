import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { SECURE_COOKIES } from '@/lib/env';
import {
  ACCESS_COOKIE,
  type Claims,
  clearedSessionCookies,
  decodeClaims,
  NONCE_COOKIE,
  sessionCookies,
  type SessionTokens,
} from './session';

/** Who is signed in, from the access token cookie (renewed by proxy.ts before this runs). */
export async function currentClaims(): Promise<Claims | undefined> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  return token === undefined || token === '' ? undefined : decodeClaims(token);
}

/** For pages that need an account: sends a visitor to sign in and back to `nextPath` afterwards. */
export async function requireClaims(locale: Locale, nextPath: string): Promise<Claims> {
  const claims = await currentClaims();
  if (claims === undefined) return redirect({ href: signInHref(nextPath), locale });
  return claims;
}

export const signInHref = (nextPath: string) =>
  `/sign-in?next=${encodeURIComponent(nextPath)}` as const;

/** Server Actions only: keeps the session the API opened. */
export async function storeSession(session: SessionTokens): Promise<void> {
  const jar = await cookies();
  for (const cookie of sessionCookies(session, SECURE_COOKIES)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
}

/** Server Actions only. */
export async function forgetSession(): Promise<void> {
  const jar = await cookies();
  for (const cookie of clearedSessionCookies(SECURE_COOKIES)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
}

/** The nonce proxy.ts gave this browser for Google and Apple, if any. */
export async function currentNonce(): Promise<string | undefined> {
  const value = (await cookies()).get(NONCE_COOKIE)?.value;
  return value === undefined || value === '' ? undefined : value;
}
