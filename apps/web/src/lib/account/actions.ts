'use server';

import { hasLocale } from 'next-intl';
import { cookies } from 'next/headers';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { forgetSession } from '@/lib/auth/server';
import {
  CONSENT_COOKIE,
  CONSENT_POLICY_VERSION,
  consentCookieOptions,
  serializeConsent,
} from '@/lib/consent/policy';
import { SECURE_COOKIES } from '@/lib/env';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

export interface ProfileValues {
  name: string;
  preferredLanguage: string;
}

/** Name and language. A new language moves the person to the same page in that language. */
export async function updateProfile(
  locale: string,
  _previous: FormStatus<ProfileValues>,
  formData: FormData,
): Promise<FormStatus<ProfileValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['name', 'preferredLanguage']);
  const preferredLanguage = asLocale(values.preferredLanguage ?? lang);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PATCH('/v1/me', {
        body: {
          name: values.name === undefined || values.name === '' ? null : values.name,
          preferredLanguage,
        },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  if (preferredLanguage !== lang) redirect({ href: '/account', locale: preferredLanguage });
  return { status: 'success', values };
}

export async function changePassword(
  locale: string,
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/me/password', {
        body: {
          currentPassword: text(formData, 'currentPassword'),
          newPassword: text(formData, 'newPassword'),
        },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  return { status: 'success' };
}

export interface ConsentValues {
  analytics: string;
}

/** The account's analytics choice; the device cookie follows so the banner agrees. */
export async function updateConsent(
  locale: string,
  _previous: FormStatus<ConsentValues>,
  formData: FormData,
): Promise<FormStatus<ConsentValues>> {
  const lang = asLocale(locale);
  const granted = formData.get('analytics') === 'on';
  const values = { analytics: granted ? 'on' : 'off' };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/me/consents', {
        body: { purpose: 'analytics', granted, policyVersion: CONSENT_POLICY_VERSION },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  (await cookies()).set(
    CONSENT_COOKIE,
    serializeConsent({ analytics: granted, policyVersion: CONSENT_POLICY_VERSION }),
    consentCookieOptions(SECURE_COOKIES),
  );
  return { status: 'success', values };
}

/** Erases the account at the API, then ends the session here. */
export async function eraseAccount(
  locale: string,
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  const password = text(formData, 'password');
  try {
    const api = await serverApi({ lang });
    await unwrap(api.POST('/v1/me/erasure', { body: password === '' ? {} : { password } }));
  } catch (error) {
    return failed(error, {});
  }
  await forgetSession();
  return redirect({ href: '/?erased=1', locale: lang });
}
