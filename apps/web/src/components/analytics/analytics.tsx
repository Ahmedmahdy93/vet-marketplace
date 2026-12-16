import { AnalyticsClient } from '@/components/analytics/analytics-client';
import { analyticsConsent } from '@/lib/analytics/server';
import { analyticsSettings } from '@/lib/analytics/settings';
import { currentClaims } from '@/lib/auth/server';

/**
 * Product analytics for the page (architecture doc, "Analytics"): the visitor's answer from the
 * consent cookie, who is signed in, and PostHog's settings, which only production has.
 */
export async function Analytics() {
  const [consent, claims] = await Promise.all([analyticsConsent(), currentClaims()]);
  const settings = analyticsSettings();
  return (
    <AnalyticsClient
      postHogKey={settings?.key}
      postHogHost={settings?.host}
      consent={consent}
      userId={claims?.userId}
    />
  );
}
