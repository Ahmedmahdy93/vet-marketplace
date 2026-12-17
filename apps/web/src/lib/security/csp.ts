import { analyticsSettings } from '@/lib/analytics/settings';
import { randomUrlSafe } from '@/lib/random';

/** Google's sign-in button (Google Identity Services), as Google's CSP guide lists it. */
const GOOGLE_SIGN_IN = 'https://accounts.google.com/gsi/';
/** Apple's sign-in script and the window it opens. */
const APPLE_SCRIPT = 'https://appleid.cdn-apple.com';
const APPLE_SIGN_IN = 'https://appleid.apple.com';
/** The S3 stand-in of docker-compose.yml, which `next dev` uses unless told otherwise. */
const LOCAL_UPLOADS = 'http://localhost:4566';

/** What the policy of this deployment allows beyond the site itself, read once at start. */
export interface PolicySources {
  /** `next dev` needs eval for its error overlay; a production build never does. */
  readonly development: boolean;
  /** Over https, the browser upgrades any http: address on the page instead of loading it. */
  readonly secure: boolean;
  /** The uploads bucket: the browser posts files there and shows signed links from there. */
  readonly uploads: string | undefined;
  /** PostHog's relay, where the browser sends events once the visitor accepted (production). */
  readonly analytics: string | undefined;
  /** The sign-in providers configured, whose scripts and frames the sign-in pages need. */
  readonly google: boolean;
  readonly apple: boolean;
}

/**
 * The sources of this deployment, from the web task's variables: `UPLOADS_ORIGIN` (the bucket's
 * https origin; in development the local stand-in unless set), `POSTHOG_HOST` with
 * `POSTHOG_KEY`, `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID`, and whether the site is served over https.
 */
export function policySources(
  secure: boolean,
  env: Readonly<Record<string, string | undefined>> = process.env,
): PolicySources {
  const development = env.NODE_ENV === 'development';
  return {
    development,
    secure,
    uploads: originOf(env.UPLOADS_ORIGIN) ?? (development ? LOCAL_UPLOADS : undefined),
    analytics: analyticsSettings(env)?.host,
    google: (env.GOOGLE_CLIENT_ID ?? '').trim() !== '',
    apple: (env.APPLE_CLIENT_ID ?? '').trim() !== '',
  };
}

/** A fresh nonce for one response: 128 random bits. */
export const newCspNonce = (): string => randomUrlSafe(16);

/**
 * The Content-Security-Policy of one page. Scripts run only when they carry this response's
 * nonce, or when a script that did loaded them ('strict-dynamic'): Next.js puts the nonce on its
 * own scripts when it finds it in the request's policy, so an injected `<script>` or `onclick`
 * never runs. Styles may be inline (components position themselves with style attributes, which
 * a nonce cannot cover). Everything else comes from the site, the uploads bucket, the analytics
 * relay and the sign-in providers configured. Those are on every page, not only the sign-in
 * pages: a link there navigates in the browser, which keeps the policy of the page it came from.
 * Nothing may frame the site, and forms post only to it.
 */
export function contentSecurityPolicy(nonce: string, sources: PolicySources): string {
  const { google, apple } = sources;
  const uploads = sources.uploads === undefined ? [] : [sources.uploads];
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    [
      'script-src',
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // For browsers without 'strict-dynamic', which still need the hosts named.
      ...(google ? [`${GOOGLE_SIGN_IN}client`] : []),
      ...(apple ? [APPLE_SCRIPT] : []),
      ...(sources.development ? ["'unsafe-eval'"] : []),
    ],
    ['style-src', "'self'", "'unsafe-inline'", ...(google ? [`${GOOGLE_SIGN_IN}style`] : [])],
    ['img-src', "'self'", 'data:', 'blob:', ...uploads],
    ['font-src', "'self'"],
    [
      'connect-src',
      "'self'",
      ...uploads,
      ...(sources.analytics === undefined ? [] : [sources.analytics]),
      ...(google ? [GOOGLE_SIGN_IN] : []),
      ...(apple ? [APPLE_SIGN_IN] : []),
    ],
    [
      'frame-src',
      ...(google || apple ? [] : ["'none'"]),
      ...(google ? [GOOGLE_SIGN_IN] : []),
      ...(apple ? [APPLE_SIGN_IN] : []),
    ],
    ['worker-src', "'self'"],
    ['manifest-src', "'self'"],
    ['media-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  const policy = directives.map((directive) => directive.join(' '));
  if (sources.secure) policy.push('upgrade-insecure-requests');
  return policy.join('; ');
}

/** An https origin, or http on the developer's own machine; without a path. */
function originOf(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return undefined;
  return url.origin;
}
