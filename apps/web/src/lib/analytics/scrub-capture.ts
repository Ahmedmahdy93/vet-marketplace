/**
 * What PostHog's `before_send` sees of an event: its properties and the person properties set
 * with it. Changed in place, as PostHog's own examples do.
 */
export interface CaptureLike {
  properties: Record<string, unknown>;
  $set?: Record<string, unknown>;
  $set_once?: Record<string, unknown>;
}

/**
 * PostHog repeats what it reads from a landing address under several names: as the event's own
 * (`$current_url`), the person's first one (`$initial_current_url`) and the session's first one
 * (`$session_entry_url`). Rules go by the name without those prefixes, so every copy is caught.
 */
const COPY_PREFIXES = ['$initial_', '$session_entry_'];
/** Page titles name organizations and stores, which can be people's names. */
const DROPPED = new Set(['title', '$title']);
/**
 * The values PostHog reads from a landing address's query string (campaign tags and ad click
 * ids, which people write and which follow a visitor across sites) and the words a visitor
 * typed into a search engine: dropped under every name.
 */
const CAMPAIGN =
  /^(?:utm_[a-z_]+|gad_source|mc_cid|gclid|gclsrc|dclid|gbraid|wbraid|fbclid|msclkid|twclid|li_fat_id|igshid|ttclid|rdt_cid|epik|qclid|sccid|oppref|bfcid|irclid|_kx|ph_keyword)$/u;

/**
 * Takes out of every event what could say who the visitor is (architecture doc, "Analytics":
 * PostHog events never carry people's names, phone numbers or addresses): query strings (search
 * words, campaign links, sign-in links) and fragments of every address, the path of every
 * referring page, campaign values and click ids, and page titles. Campaign values reach PostHog
 * only through the scrubbed first touch (`first_touch_*`).
 */
export function scrubCapture<C extends CaptureLike>(capture: C): C {
  scrubProperties(capture.properties);
  if (capture.$set !== undefined) scrubProperties(capture.$set);
  if (capture.$set_once !== undefined) scrubProperties(capture.$set_once);
  return capture;
}

function scrubProperties(properties: Record<string, unknown>): void {
  for (const key of Object.keys(properties)) {
    const name = baseName(key);
    if (DROPPED.has(name) || CAMPAIGN.test(name)) {
      Reflect.deleteProperty(properties, key);
    } else if (name.endsWith('url')) {
      properties[key] = pageAddress(properties[key]);
    } else if (name.endsWith('referrer')) {
      properties[key] = referrerOrigin(properties[key]);
    }
  }
}

/** A property's name without PostHog's `$initial_` or `$session_entry_` prefix. */
function baseName(key: string): string {
  const prefix = COPY_PREFIXES.find((candidate) => key.startsWith(candidate));
  return prefix === undefined ? key : key.slice(prefix.length);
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
