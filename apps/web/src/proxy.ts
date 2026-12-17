import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { apiBaseUrl } from './lib/api/base-url';
import { trustProxyHops, viewerAddress } from './lib/api/viewer-address';
import { createSessionRefresher } from './lib/auth/refresh';
import {
  ACCESS_COOKIE,
  clearedSessionCookies,
  type CookieSpec,
  isExpired,
  needsRenewal,
  newNonce,
  NONCE_COOKIE,
  nonceCookie,
  REFRESH_COOKIE,
  sessionCookies,
} from './lib/auth/session';
import { newVisitorId, VISITOR_ID_COOKIE, visitorIdCookieOptions } from './lib/consent/visitor-id';
import { contentSecurityPolicy, newCspNonce, policySources } from './lib/security/csp';
import { secureCookies } from './lib/web-url';

const withLocale = createMiddleware(routing);
const refreshSession = createSessionRefresher({ baseUrl: apiBaseUrl() });
const SECURE = secureCookies();
const PROXY_HOPS = trustProxyHops();
const POLICY_SOURCES = policySources(SECURE);
/** The pages that hand a nonce to Google and Apple. */
const SOCIAL_SIGN_IN_PAGES = /^\/(?:[a-z]{2}\/)?(?:sign-in|sign-up)(?:\/|$)/;

/**
 * Runs before every page and action. It adds the locale prefix (`/` becomes `/ar`), renews the
 * session's access token when it is about to expire and hands the new one to this very render,
 * gives a new visitor the pseudonymous id that consent records are kept under, gives the
 * sign-in pages a nonce for the social buttons, and sets the page's Content-Security-Policy with
 * a nonce of its own (Next.js reads it from the request and puts it on the scripts it renders).
 */
export async function proxy(request: NextRequest) {
  const changed: CookieSpec[] = [];
  const keep = (cookie: CookieSpec) => {
    request.cookies.set(cookie.name, cookie.value); // seen by this render
    changed.push(cookie); // and kept by the browser
  };

  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken !== undefined && refreshToken !== '' && needsRenewal(accessToken)) {
    const outcome = await refreshSession(
      refreshToken,
      viewerAddress(request.headers.get('x-forwarded-for'), PROXY_HOPS),
    );
    if (outcome.kind === 'renewed') {
      for (const cookie of sessionCookies(outcome.session, SECURE)) keep(cookie);
    } else if (
      outcome.kind === 'expired' &&
      (accessToken === undefined || isExpired(accessToken))
    ) {
      // The session ended for good. (A renewal that merely lost a race keeps its still-valid token.)
      for (const cookie of clearedSessionCookies(SECURE)) {
        request.cookies.delete(cookie.name);
        changed.push(cookie);
      }
    }
  }

  if (!request.cookies.has(VISITOR_ID_COOKIE)) {
    keep({
      name: VISITOR_ID_COOKIE,
      value: newVisitorId(),
      options: visitorIdCookieOptions(SECURE),
    });
  }
  if (SOCIAL_SIGN_IN_PAGES.test(request.nextUrl.pathname) && !request.cookies.has(NONCE_COOKIE)) {
    keep(nonceCookie(newNonce(), SECURE));
  }

  const policy = contentSecurityPolicy(newCspNonce(), POLICY_SOURCES);
  request.headers.set('Content-Security-Policy', policy);
  const response = withLocale(request);
  response.headers.set('Content-Security-Policy', policy);
  for (const cookie of changed) {
    response.cookies.set({ name: cookie.name, value: cookie.value, ...cookie.options });
  }
  return response;
}

export const config = {
  // Everything but Next internals, the health route, the API's paths this app forwards (the
  // product-view beacon) and files with an extension.
  matcher: '/((?!api|v1/|_next|_vercel|.*\\..*).*)',
};
