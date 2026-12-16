import { scrubCampaignValue, scrubDomain } from './scrub.js';

/**
 * Where a visitor first came from (architecture doc, "Analytics", "Identity and attribution"):
 * the landing address's `utm_source`, `utm_medium` and `utm_campaign` and the referring site's
 * domain, each scrubbed. All four null is a direct visit, which is an answer too: the first
 * touch stays direct even when a later visit comes from a campaign.
 */
export interface FirstTouch {
  readonly source: string | null;
  readonly medium: string | null;
  readonly campaign: string | null;
  readonly referrerDomain: string | null;
}

/** The header the web app sends with a sign-up, carrying `serializeFirstTouch`'s text. */
export const FIRST_TOUCH_HEADER = 'x-first-touch';

/** How long the web app keeps a first touch after the visitor accepted analytics: 90 days. */
export const FIRST_TOUCH_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

/** The longest serialized first touch accepted back. */
const MAX_SERIALIZED_LENGTH = 2_000;

const KEYS = [
  ['source', 's'],
  ['medium', 'm'],
  ['campaign', 'c'],
  ['referrerDomain', 'r'],
] as const satisfies readonly (readonly [keyof FirstTouch, string])[];

/**
 * The first touch of a landing: the campaign values of its address and the referring site, when
 * that site is not this one. Null for an address that does not parse.
 */
export function firstTouchFromLanding(landingUrl: string, referrer: string): FirstTouch | null {
  const landing = parseUrl(landingUrl);
  if (landing === undefined) return null;
  const from = parseUrl(referrer);
  const external = from !== undefined && !sameSite(from.hostname, landing.hostname);
  return {
    source: scrubCampaignValue(landing.searchParams.get('utm_source')),
    medium: scrubCampaignValue(landing.searchParams.get('utm_medium')),
    campaign: scrubCampaignValue(landing.searchParams.get('utm_campaign')),
    referrerDomain: external ? scrubDomain(from.hostname) : null,
  };
}

/**
 * The first touch as one ASCII line, safe in a cookie and an HTTP header: `v=1` and a short key
 * per value present, form-encoded.
 */
export function serializeFirstTouch(touch: FirstTouch): string {
  const params = new URLSearchParams({ v: '1' });
  for (const [field, key] of KEYS) {
    const value = touch[field];
    if (value !== null) params.set(key, value);
  }
  return params.toString();
}

/**
 * A first touch back from `serializeFirstTouch`'s text, every value scrubbed again; null for
 * anything else. Cookies and headers come from the visitor, so nothing is taken on trust.
 */
export function parseFirstTouch(text: string | null | undefined): FirstTouch | null {
  if (text === null || text === undefined || text.length > MAX_SERIALIZED_LENGTH) return null;
  const params = new URLSearchParams(text.trim());
  if (params.get('v') !== '1') return null;
  return {
    source: scrubCampaignValue(params.get('s')),
    medium: scrubCampaignValue(params.get('m')),
    campaign: scrubCampaignValue(params.get('c')),
    referrerDomain: scrubDomain(params.get('r')),
  };
}

function parseUrl(text: string): URL | undefined {
  if (text === '') return undefined;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** The same site, `www.` or not. */
function sameSite(a: string, b: string): boolean {
  const bare = (host: string) => host.toLowerCase().replace(/^www\./u, '');
  return bare(a) === bare(b);
}
