'use client';

import { useEffect } from 'react';
import { configureAnalytics, rememberLanding } from '@/lib/analytics/client';

interface AnalyticsClientProps {
  /** PostHog's project key and relay address; absent where this deployment has no project. */
  postHogKey: string | undefined;
  postHogHost: string | undefined;
  consent: boolean;
  userId: string | undefined;
}

/** Hands the browser's analytics wrapper the page's answer; renders nothing. */
export function AnalyticsClient({
  postHogKey,
  postHogHost,
  consent,
  userId,
}: AnalyticsClientProps) {
  useEffect(() => {
    rememberLanding();
  }, []);
  useEffect(() => {
    configureAnalytics({
      settings:
        postHogKey === undefined || postHogHost === undefined
          ? undefined
          : { key: postHogKey, host: postHogHost },
      consent,
      userId,
    });
  }, [postHogKey, postHogHost, consent, userId]);
  return null;
}
