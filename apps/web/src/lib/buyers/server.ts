import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import {
  type Account,
  accountPath,
  type Buyer,
  type BuyerFilter,
  type BuyerPage,
  buyerPath,
  buyerQuery,
  buyersPath,
} from './forms';

async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

/** Buyer organizations, newest first, found by name or tax number, type, verification or standing. */
export async function loadBuyers(locale: Locale, filter: BuyerFilter): Promise<BuyerPage> {
  const path = buyersPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/organizations', { params: { query: buyerQuery(filter) } })),
  );
}

export const loadBuyer = cache(async (locale: Locale, organizationId: string): Promise<Buyer> => {
  const path = buyerPath(organizationId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(
        api.GET('/v1/admin/organizations/{organizationId}', {
          params: { path: { organizationId } },
        }),
      ),
    ),
  );
});

export const loadAccount = cache(async (locale: Locale, userId: string): Promise<Account> => {
  const path = accountPath(userId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(unwrap(api.GET('/v1/admin/users/{userId}', { params: { path: { userId } } }))),
  );
});
