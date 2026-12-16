'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import {
  channelsFrom,
  type Delivery,
  type MessagePreview,
  notificationsPath,
  previewBody,
  templateBody,
  type TemplateKey,
  type TemplateValues,
  templateValuesFrom,
  testMessageBody,
  type TestMessageValues,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** Every notification page shows fresh data after a change. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${notificationsPath()}`, 'layout');
};

/** Saves a template in place; the page shows the saved state with its new version. */
export async function saveTemplate(
  locale: string,
  key: TemplateKey,
  languages: readonly string[],
  _previous: FormStatus<TemplateValues>,
  formData: FormData,
): Promise<FormStatus<TemplateValues>> {
  const lang = asLocale(locale);
  const values = templateValuesFrom(formData, languages);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/admin/notifications/templates/{key}', {
        params: { path: { key } },
        body: templateBody(values, languages, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success' };
}

/** What the preview form shows: the rendered message, or why the API could not render it. */
export type PreviewState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'success';
      readonly preview: MessagePreview;
      /** What was typed, so the form keeps it: a submitted form otherwise resets its fields. */
      readonly values: Partial<Record<string, string>>;
    }
  | (FormStatus & { readonly status: 'error' });

/** Renders the template as it is saved, in one language, with the typed values over the samples. */
export async function previewTemplate(
  locale: string,
  key: TemplateKey,
  params: readonly string[],
  _previous: PreviewState,
  formData: FormData,
): Promise<PreviewState> {
  const lang = asLocale(locale);
  const language = text(formData, 'language').trim();
  const values = textValues(formData, ['language', ...params.map((param) => `values.${param}`)]);
  try {
    const api = await serverApi({ lang });
    const preview = await unwrap(
      api.POST('/v1/admin/notifications/templates/{key}/preview', {
        params: { path: { key } },
        body: previewBody(language, params, formData),
      }),
    );
    return { status: 'success', preview, values };
  } catch (error) {
    return failed(error, values) as PreviewState;
  }
}

/** What the test message form shows: one delivery row per channel tried. */
export type TestMessageState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'success';
      readonly deliveries: Delivery[];
      readonly values: TestMessageValues;
    }
  | (FormStatus<TestMessageValues> & { readonly status: 'error' });

/** Sends the test template to one person in their language, through the channels ticked. */
export async function sendTestMessage(
  locale: string,
  _previous: TestMessageState,
  formData: FormData,
): Promise<TestMessageState> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['userId']);
  try {
    const api = await serverApi({ lang });
    const { deliveries } = await unwrap(
      api.POST('/v1/admin/notifications/test-messages', {
        body: testMessageBody(values, channelsFrom(formData)),
      }),
    );
    refresh(lang);
    return { status: 'success', deliveries, values: { userId: values.userId ?? '' } };
  } catch (error) {
    return failed(error, values) as TestMessageState;
  }
}

/** Queues a failed delivery again; the page shows it queued. */
export async function retryDelivery(locale: string, deliveryId: string): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/notifications/deliveries/{deliveryId}/retry', {
        params: { path: { deliveryId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return { status: 'success' };
}
