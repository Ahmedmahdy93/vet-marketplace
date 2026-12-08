'use server';

import { hasLocale } from 'next-intl';
import { cookies } from 'next/headers';
import { routing } from '@/i18n/routing';
import { serverApi } from '@/lib/api/server';
import {
  CONSENT_COOKIE,
  CONSENT_POLICY_VERSION,
  consentCookieOptions,
  serializeConsent,
} from './policy';
import { isVisitorId, VISITOR_ID_COOKIE } from './visitor-id';

/**
 * The banner's two buttons. The choice is recorded at the API under the visitor id (an
 * append-only consent record) and kept in a cookie so the banner stays away. A failed API call
 * still keeps the cookie: the person answered, and asking again would be the wrong fix.
 * The banner binds the page's locale as the first argument (see serverApi).
 */
export async function recordConsent(locale: string, formData: FormData): Promise<void> {
  const granted = formData.get('decision') === 'accept';
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const jar = await cookies();
  const visitorId = jar.get(VISITOR_ID_COOKIE)?.value;

  if (isVisitorId(visitorId)) {
    try {
      const api = await serverApi({ lang });
      const { error, response } = await api.POST('/v1/consents', {
        body: { visitorId, purpose: 'analytics', granted, policyVersion: CONSENT_POLICY_VERSION },
      });
      if (error) {
        console.warn('Consent record refused by the API', {
          status: response.status,
          code: error.code,
        });
      }
    } catch (cause) {
      console.warn('Consent record not sent', {
        cause: cause instanceof Error ? cause.message : 'unknown',
      });
    }
  }

  jar.set(
    CONSENT_COOKIE,
    serializeConsent({ analytics: granted, policyVersion: CONSENT_POLICY_VERSION }),
    consentCookieOptions(process.env.NODE_ENV === 'production'),
  );
}
