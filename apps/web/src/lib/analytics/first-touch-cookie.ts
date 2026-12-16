import {
  FIRST_TOUCH_MAX_AGE_SECONDS,
  type FirstTouch,
  parseFirstTouch,
  serializeFirstTouch,
} from '@vet/analytics-events';

/**
 * Where a visitor first came from, kept first-party for 90 days once they accepted analytics
 * (architecture doc, "Analytics": the wrapper holds landing UTM parameters and the referrer's
 * domain in memory and drops them unless the visitor accepts). Not httpOnly: the browser writes it
 * after the visitor's answer, and the sign-up actions send it on to the API as `X-First-Touch`.
 */
export const FIRST_TOUCH_COOKIE = 'vet_ft';

/** The cookie's value: the serialized first touch, URI-encoded as Next.js reads cookies back. */
export const firstTouchCookieValue = (touch: FirstTouch): string =>
  encodeURIComponent(serializeFirstTouch(touch));

/** The first touch a `document.cookie` string holds, or null. */
export function readFirstTouchCookie(cookieHeader: string): FirstTouch | null {
  const value = cookieValue(cookieHeader, FIRST_TOUCH_COOKIE);
  if (value === undefined) return null;
  try {
    return parseFirstTouch(decodeURIComponent(value));
  } catch {
    return null;
  }
}

/** Whether a `document.cookie` string holds the cookie, readable or not. */
export const hasFirstTouchCookie = (cookieHeader: string): boolean =>
  cookieValue(cookieHeader, FIRST_TOUCH_COOKIE) !== undefined;

/** The `document.cookie` assignment that keeps a first touch for 90 days. */
export function firstTouchCookie(touch: FirstTouch, secure: boolean): string {
  return [
    `${FIRST_TOUCH_COOKIE}=${firstTouchCookieValue(touch)}`,
    `Max-Age=${String(FIRST_TOUCH_MAX_AGE_SECONDS)}`,
    'Path=/',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

/** The `document.cookie` assignment that deletes it, when the visitor refuses analytics. */
export function expiredFirstTouchCookie(secure: boolean): string {
  return [
    `${FIRST_TOUCH_COOKIE}=`,
    'Max-Age=0',
    'Path=/',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

/**
 * The first touch as PostHog super properties, named as on the server's `user_registered`
 * event, so the browser's events and the account's carry the same values.
 */
export function firstTouchProperties(touch: FirstTouch): Record<string, string | null> {
  return {
    first_touch_source: touch.source,
    first_touch_medium: touch.medium,
    first_touch_campaign: touch.campaign,
    first_touch_referrer_domain: touch.referrerDomain,
  };
}

function cookieValue(cookieHeader: string, name: string): string | undefined {
  for (const pair of cookieHeader.split(';')) {
    const at = pair.indexOf('=');
    if (at === -1) continue;
    if (pair.slice(0, at).trim() === name) return pair.slice(at + 1).trim();
  }
  return undefined;
}
