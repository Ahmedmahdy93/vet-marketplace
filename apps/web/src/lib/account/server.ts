import 'server-only';
import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { isApiError } from '@/lib/api/problem';
import { type ApiClient } from '@/lib/api/client';
import { serverApi } from '@/lib/api/server';
import { requireClaims, signInHref } from '@/lib/auth/server';

/** The API client for a page that needs an account; visitors are sent to sign in and back. */
export async function signedInApi(locale: Locale, nextPath: string): Promise<ApiClient> {
  await requireClaims(locale, nextPath);
  return serverApi({ lang: locale });
}

/**
 * Resolves the call, or sends the person to sign in when the API no longer accepts their token
 * (signed out everywhere, password changed, account suspended).
 */
export async function orSignIn<T>(locale: Locale, nextPath: string, call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 401) {
      return redirect({ href: signInHref(nextPath), locale });
    }
    throw error;
  }
}
