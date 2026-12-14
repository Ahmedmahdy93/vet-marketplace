/**
 * The buyer's governorate: a cookie every storefront page reads, so product lists and offers show
 * what delivers there. The browser never reads it (httpOnly); only the Server Action in
 * ./actions.ts sets or clears it. Nothing here touches Next.js, so the unit tests cover it.
 */
import { type Locale, routing } from '@/i18n/routing';

export const REGION_COOKIE = 'vet_region';

const REGION_CODE = /^EG-[A-Z]{1,3}$/;

/** A governorate code as the API spells it (ISO 3166-2, such as EG-C for Cairo). */
export const isRegionCode = (value: string | undefined): value is string =>
  value !== undefined && REGION_CODE.test(value);

export function regionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  };
}

export interface ReturnTarget {
  readonly locale: Locale;
  /** The path without its locale prefix (next-intl adds it back), with the page's query. */
  readonly href: string;
}

/**
 * Where the picker's form came from, from the request's Referer, so the page renders again for
 * the chosen governorate: its path without the locale prefix, with its query. The path stays
 * percent-encoded as the browser sent it: a redirect's Location header takes nothing else. No
 * referer, or one without a locale, means the home page in the page's language.
 */
export function returnTarget(referer: string | null | undefined, fallback: Locale): ReturnTarget {
  const home: ReturnTarget = { locale: fallback, href: '/' };
  if (referer === null || referer === undefined) return home;
  let url: URL;
  try {
    url = new URL(referer);
  } catch {
    return home;
  }
  const locale = routing.locales.find(
    (code) => url.pathname === `/${code}` || url.pathname.startsWith(`/${code}/`),
  );
  if (locale === undefined) return home;
  const path = url.pathname.slice(locale.length + 1);
  return { locale, href: `${path === '' ? '/' : path}${url.search}` };
}
