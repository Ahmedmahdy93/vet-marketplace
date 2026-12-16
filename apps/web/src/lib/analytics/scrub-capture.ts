/**
 * What PostHog's `before_send` sees of an event: its properties and the person properties set
 * with it. Changed in place, as PostHog's own examples do.
 */
export interface CaptureLike {
  properties: Record<string, unknown>;
  $set?: Record<string, unknown>;
  $set_once?: Record<string, unknown>;
}

/** Properties holding the page's address: kept without the query string and the fragment. */
const PAGE_ADDRESSES = ['$current_url', '$initial_current_url', '$prev_pageview_url'];
/** Properties holding the page the visitor came from: kept as its origin. */
const REFERRERS = ['$referrer', '$initial_referrer'];
/** Page titles name organizations and stores, which can be people's names. */
const DROPPED = ['title', '$title'];

/**
 * Takes out of every event what could say who the visitor is (architecture doc, "Analytics":
 * PostHog events never carry people's names, phone numbers or addresses): query strings (search
 * words, campaign links, sign-in links), fragments, the path of the referring page and page
 * titles. Campaign values reach PostHog only through the scrubbed first touch.
 */
export function scrubCapture<C extends CaptureLike>(capture: C): C {
  scrubProperties(capture.properties);
  if (capture.$set !== undefined) scrubProperties(capture.$set);
  if (capture.$set_once !== undefined) scrubProperties(capture.$set_once);
  return capture;
}

function scrubProperties(properties: Record<string, unknown>): void {
  for (const key of PAGE_ADDRESSES) {
    if (key in properties) properties[key] = pageAddress(properties[key]);
  }
  for (const key of REFERRERS) {
    if (key in properties) properties[key] = referrerOrigin(properties[key]);
  }
  for (const key of DROPPED) Reflect.deleteProperty(properties, key);
}

/** An address without its query string and fragment; anything that is not an address stays. */
export function pageAddress(value: unknown): unknown {
  if (!isAddress(value)) return value;
  const url = parsedUrl(value);
  return url === undefined ? null : `${url.origin}${url.pathname}`;
}

/** The origin of the referring page; PostHog's `$direct` and other markers stay. */
export function referrerOrigin(value: unknown): unknown {
  if (!isAddress(value)) return value;
  return parsedUrl(value)?.origin ?? null;
}

const isAddress = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:/iu.test(value.trim());

function parsedUrl(value: string): URL | undefined {
  try {
    return new URL(value.trim());
  } catch {
    return undefined;
  }
}
