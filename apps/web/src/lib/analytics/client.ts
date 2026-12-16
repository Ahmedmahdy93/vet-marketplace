import {
  type ClientEventName,
  type ClientEvents,
  type FirstTouch,
  firstTouchFromLanding,
  type Track,
} from '@vet/analytics-events';
import {
  expiredFirstTouchCookie,
  firstTouchCookie,
  hasFirstTouchCookie,
  readFirstTouchCookie,
} from './first-touch-cookie';
import type { PostHog } from './posthog';
import type { AnalyticsSettings } from './settings';

/**
 * Product analytics in the browser (architecture doc, "Analytics"). Everything goes through
 * `track`, typed by the event catalog of `@vet/analytics-events`, so an unknown event or one the
 * server alone sends (orders) does not compile. Nothing leaves the browser before the visitor
 * accepts analytics: until then events wait in memory (a few, for the page being opened), and a
 * refusal drops them. PostHog itself is downloaded only after acceptance and only where this
 * deployment has a project (production). The landing's campaign values and referring domain are
 * read once per page load and kept in memory; accepted, they become the 90-day first-touch cookie
 * that sign-up sends to the API. Signing in identifies the person by their user id, as the
 * server's events do; signing out resets PostHog to a new anonymous id.
 */

export interface AnalyticsState {
  /** PostHog's project and relay, where this deployment has them. */
  readonly settings: AnalyticsSettings | undefined;
  /** Whether the visitor accepted analytics under the current policy. */
  readonly consent: boolean;
  /** The signed-in person, by user id. */
  readonly userId: string | undefined;
}

interface WaitingEvent {
  readonly name: ClientEventName;
  readonly properties: ClientEvents[ClientEventName];
}

/** Events kept while the page waits for the answer or for PostHog to load. */
const MAX_WAITING = 50;

/** undefined until read; null when the landing address did not parse. */
let landing: FirstTouch | null | undefined;
let state: AnalyticsState | undefined;
let client: PostHog | undefined;
let loading = false;
let waiting: WaitingEvent[] = [];

const inBrowser = (): boolean => typeof window !== 'undefined';
const secureCookie = (): boolean => window.location.protocol === 'https:';

/** Reads the landing's campaign values and referring domain, once per page load. */
export function rememberLanding(): void {
  if (!inBrowser() || landing !== undefined) return;
  landing = firstTouchFromLanding(window.location.href, document.referrer);
}

/** Sends a catalog event, or keeps it until the visitor's answer is known. */
export const track: Track = (name, properties) => {
  if (!inBrowser()) return;
  if (state !== undefined && (!state.consent || state.settings === undefined)) return;
  if (client !== undefined) {
    client.capture(name, { ...properties });
    return;
  }
  if (waiting.length < MAX_WAITING) waiting.push({ name, properties });
};

/** The provider's answer for this page: consent, PostHog's settings and who is signed in. */
export function configureAnalytics(next: AnalyticsState): void {
  if (!inBrowser()) return;
  state = next;
  if (!next.consent) {
    refuse();
    return;
  }
  keepFirstTouch();
  const { settings } = next;
  if (settings === undefined) {
    waiting = [];
    return;
  }
  if (client !== undefined) {
    if (client.has_opted_out_capturing()) client.opt_in_capturing();
    follow(client, next.userId);
    return;
  }
  if (loading) return;
  loading = true;
  const firstTouch = readFirstTouchCookie(document.cookie) ?? landing ?? null;
  import('./posthog')
    .then(({ startPostHog }) => {
      client = startPostHog(settings, firstTouch);
      if (state?.consent === true) follow(client, state.userId);
      else refuse();
    })
    .catch(() => {
      // Blocked or offline: the page works without analytics.
      waiting = [];
    })
    .finally(() => {
      loading = false;
    });
}

/** Identifies or resets PostHog as the session changed, then sends what was waiting. */
function follow(posthog: PostHog, userId: string | undefined): void {
  const identified = posthog.get_property('$user_state') === 'identified';
  if (userId === undefined) {
    if (identified) posthog.reset();
  } else if (posthog.get_distinct_id() !== userId) {
    if (identified) posthog.reset();
    posthog.identify(userId);
  }
  const sending = waiting;
  waiting = [];
  for (const event of sending) posthog.capture(event.name, { ...event.properties });
}

/** A refusal: nothing waits, the first touch goes, and a loaded PostHog stops and forgets. */
function refuse(): void {
  waiting = [];
  if (hasFirstTouchCookie(document.cookie))
    document.cookie = expiredFirstTouchCookie(secureCookie());
  if (client !== undefined && !client.has_opted_out_capturing()) {
    client.opt_out_capturing();
    client.reset();
  }
}

/** Accepted: the landing becomes the first touch, unless an earlier visit already left one. */
function keepFirstTouch(): void {
  if (landing === undefined || landing === null || hasFirstTouchCookie(document.cookie)) return;
  document.cookie = firstTouchCookie(landing, secureCookie());
}
