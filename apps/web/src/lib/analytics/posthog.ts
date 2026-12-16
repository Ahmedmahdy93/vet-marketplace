import type { FirstTouch } from '@vet/analytics-events';
import posthog, { type PostHog, type PostHogConfig } from 'posthog-js';
import { firstTouchProperties } from './first-touch-cookie';
import { scrubCapture } from './scrub-capture';
import type { AnalyticsSettings } from './settings';

export type { PostHog };

/**
 * The one module that imports posthog-js (a lint rule keeps it so). `./client` imports it
 * dynamically once the visitor accepted analytics, so the library is not even downloaded before.
 */

/** PostHog's own interface, where people open the events this site sends. */
const POSTHOG_APP = 'https://eu.posthog.com';

/**
 * Only what the typed catalog sends, plus page views (architecture doc, "Analytics": autocapture,
 * session replay and AI features off): nothing PostHog would collect on its own, no scripts
 * loaded from PostHog, no feature-flag or remote-config calls, campaign values only through the
 * scrubbed first touch, and every event through `scrubCapture`.
 */
export function postHogOptions(settings: AnalyticsSettings): Partial<PostHogConfig> {
  return {
    api_host: settings.host,
    ui_host: POSTHOG_APP,
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    capture_pageleave: false,
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_conversations: true,
    disable_product_tours: true,
    disable_web_experiments: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    save_campaign_params: false,
    save_referrer: false,
    mask_personal_data_properties: true,
    before_send: scrubCapture,
  };
}

/** Starts PostHog and gives every later event the visitor's first touch. */
export function startPostHog(settings: AnalyticsSettings, firstTouch: FirstTouch | null): PostHog {
  posthog.init(settings.key, postHogOptions(settings));
  if (firstTouch !== null) posthog.register_once(firstTouchProperties(firstTouch));
  return posthog;
}
