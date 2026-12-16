/** Where the browser sends PostHog events: the project's key and the address of the relay. */
export interface AnalyticsSettings {
  /** The project API key (`phc_…`): public by design, it only lets a browser send events. */
  readonly key: string;
  /** The relay on a neutral subdomain that forwards to PostHog's EU region. */
  readonly host: string;
}

const PROJECT_KEY = /^phc_[A-Za-z0-9_-]{8,100}$/u;

/**
 * The PostHog settings of this deployment, read at request time from `POSTHOG_KEY` and
 * `POSTHOG_HOST` (variables of the web task, never baked into the image). Only production sets
 * them, since the free plan has one project (architecture doc, "Analytics"); anywhere else, or
 * with a value that does not look right, the site loads no product analytics at all.
 */
export function analyticsSettings(
  env: Readonly<Record<string, string | undefined>> = process.env,
): AnalyticsSettings | undefined {
  const key = env.POSTHOG_KEY?.trim();
  const host = relayAddress(env.POSTHOG_HOST);
  if (key === undefined || !PROJECT_KEY.test(key) || host === undefined) return undefined;
  return { key, host };
}

/** An https origin, or http on the developer's own machine; without a trailing slash. */
function relayAddress(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return undefined;
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return undefined;
  return url.origin;
}
