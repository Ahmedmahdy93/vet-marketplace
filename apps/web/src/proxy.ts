import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { newVisitorId, VISITOR_ID_COOKIE, visitorIdCookieOptions } from './lib/consent/visitor-id';

const withLocale = createMiddleware(routing);

/**
 * Runs before every page: adds the locale prefix (`/` becomes `/ar`) and gives a new visitor the
 * pseudonymous id that consent records are kept under (the API's `X-Visitor-Id`). Token renewal
 * for signed-in users joins here with the account screens.
 */
export function proxy(request: NextRequest) {
  const response = withLocale(request);
  if (!request.cookies.has(VISITOR_ID_COOKIE)) {
    response.cookies.set(
      VISITOR_ID_COOKIE,
      newVisitorId(),
      visitorIdCookieOptions(process.env.NODE_ENV === 'production'),
    );
  }
  return response;
}

export const config = {
  // Everything but Next internals, the health route and files with an extension.
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
