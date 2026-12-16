'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { type Locale, routing } from '@/i18n/routing';
import { adminPath } from '@/lib/admin/forms';
import type { ApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text } from '@/lib/forms';
import { organizationPath } from '@/lib/organizations/forms';
import { blockBody, liftBody } from './forms';

interface ReasonValues {
  reason: string;
}

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/**
 * Runs one step on an organization or an account. Staff pages and, for an organization, its
 * members' pages (which show the block) read fresh data afterwards, whether the step went through
 * or someone else's step got there first (409).
 */
async function run(
  locale: string,
  formData: FormData,
  call: (api: ApiClient, reason: string) => Promise<unknown>,
  organizationId?: string,
): Promise<FormStatus<ReasonValues>> {
  const lang = asLocale(locale);
  const values = { reason: text(formData, 'reason') };
  const refresh = () => {
    revalidatePath(`/${lang}${adminPath()}`, 'layout');
    if (organizationId !== undefined) {
      revalidatePath(`/${lang}${organizationPath(organizationId)}`, 'layout');
    }
  };
  try {
    const api = await serverApi({ lang });
    await call(api, values.reason);
  } catch (error) {
    refresh();
    return failed(error, values);
  }
  refresh();
  return { status: 'success' };
}

/** Stops the organization from ordering (cart, checkout, quotes); its members read the reason. */
export async function blockBuyer(
  locale: string,
  organizationId: string,
  version: number,
  _previous: FormStatus<ReasonValues>,
  formData: FormData,
): Promise<FormStatus<ReasonValues>> {
  return run(
    locale,
    formData,
    (api, reason) =>
      unwrap(
        api.POST('/v1/admin/organizations/{organizationId}/block', {
          params: { path: { organizationId } },
          body: blockBody(version, reason),
        }),
      ),
    organizationId,
  );
}

export async function unblockBuyer(
  locale: string,
  organizationId: string,
  version: number,
  _previous: FormStatus<ReasonValues>,
  formData: FormData,
): Promise<FormStatus<ReasonValues>> {
  return run(
    locale,
    formData,
    (api, reason) =>
      unwrap(
        api.POST('/v1/admin/organizations/{organizationId}/unblock', {
          params: { path: { organizationId } },
          body: liftBody(version, reason),
        }),
      ),
    organizationId,
  );
}

/** Signs the person out everywhere and refuses their sign-in until reinstated. */
export async function suspendAccount(
  locale: string,
  userId: string,
  version: number,
  _previous: FormStatus<ReasonValues>,
  formData: FormData,
): Promise<FormStatus<ReasonValues>> {
  return run(locale, formData, (api, reason) =>
    unwrap(
      api.POST('/v1/admin/users/{userId}/suspend', {
        params: { path: { userId } },
        body: blockBody(version, reason),
      }),
    ),
  );
}

export async function reinstateAccount(
  locale: string,
  userId: string,
  version: number,
  _previous: FormStatus<ReasonValues>,
  formData: FormData,
): Promise<FormStatus<ReasonValues>> {
  return run(locale, formData, (api, reason) =>
    unwrap(
      api.POST('/v1/admin/users/{userId}/reinstate', {
        params: { path: { userId } },
        body: liftBody(version, reason),
      }),
    ),
  );
}
