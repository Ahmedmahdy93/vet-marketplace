'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, textValues } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import {
  adminPath,
  decisionBody,
  type DecisionValues,
  SETTING_FIELDS,
  type SettingsValues,
  updateSettingsBody,
} from './forms';

type FeatureKey = components['schemas']['FeatureSwitch']['key'];

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** Every admin page shows fresh data after a change. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${adminPath()}`, 'layout');
};

export async function updateSettings(
  locale: string,
  _previous: FormStatus<SettingsValues>,
  formData: FormData,
): Promise<FormStatus<SettingsValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, SETTING_FIELDS);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/admin/settings', {
        body: updateSettingsBody(values, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values };
}

export async function setFeature(
  locale: string,
  key: FeatureKey,
  enabled: boolean,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/admin/features/{key}', { params: { path: { key } }, body: { enabled } }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return { status: 'success' };
}

export async function decideVerification(
  locale: string,
  organizationId: string,
  _previous: FormStatus<DecisionValues>,
  formData: FormData,
): Promise<FormStatus<DecisionValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['decision', 'reason']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/organizations/{organizationId}/verification', {
        params: { path: { organizationId } },
        body: decisionBody(values),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  revalidatePath(`/${lang}/organizations/${organizationId}`, 'layout');
  return redirect({ href: adminPath('/verifications'), locale: lang });
}

/**
 * Gives the events that failed too often another round of tries and runs the projector (admins).
 * Answers how many it queued again, which the page shows.
 */
export async function replayAnalytics(locale: string): Promise<FormStatus<{ replayed: string }>> {
  const lang = asLocale(locale);
  let replayed: number;
  try {
    const api = await serverApi({ lang });
    ({ replayed } = await unwrap(api.POST('/v1/admin/analytics/replays')));
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return { status: 'success', values: { replayed: String(replayed) } };
}
