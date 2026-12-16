import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { myStatementPath, myStatementsPath } from '@/lib/seller/forms';
import {
  type Adjustment,
  type AdjustmentFilter,
  type CommissionTerms,
  commissionPath,
  deskAdjustmentsPath,
  deskStatementPath,
  deskStatementsPath,
  type Statement,
  type StatementDetail,
  type StatementFilter,
  statementQuery,
} from './forms';

export interface StatementPage {
  readonly items: Statement[];
  readonly nextCursor: string | null;
}

export interface AdjustmentPage {
  readonly items: Adjustment[];
  readonly nextCursor: string | null;
}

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

// Staff

/** A seller's commission: what is in effect now, every agreement and every promo period. */
export async function loadCommissionTerms(
  locale: Locale,
  sellerId: string,
): Promise<CommissionTerms> {
  const path = commissionPath(sellerId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(
        api.GET('/v1/admin/sellers/{sellerId}/commission', { params: { path: { sellerId } } }),
      ),
    ),
  );
}

export async function loadDeskStatements(
  locale: Locale,
  filter: StatementFilter,
): Promise<StatementPage> {
  const path = deskStatementsPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/statements', { params: { query: statementQuery(filter) } })),
  );
}

export const loadDeskStatement = cache(
  async (locale: Locale, statementId: string): Promise<StatementDetail> => {
    const path = deskStatementPath(statementId);
    const api = await staffApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/admin/statements/{statementId}', { params: { path: { statementId } } }),
        ),
      ),
    );
  },
);

/** Every store's adjustments, newest first: by kind, waiting or on a statement, or one store's. */
export async function loadDeskAdjustments(
  locale: Locale,
  filter: AdjustmentFilter,
  /** The page the list is on, for the sign-in redirect: the adjustments page or a store's. */
  path: string = deskAdjustmentsPath(),
): Promise<AdjustmentPage> {
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/admin/statement-adjustments', { params: { query: statementQuery(filter) } }),
    ),
  );
}

// The store's team

export async function loadMyCommissionTerms(
  locale: Locale,
  sellerId: string,
): Promise<CommissionTerms> {
  const path = myStatementsPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/sellers/{sellerId}/commission', { params: { path: { sellerId } } })),
  );
}

export async function loadMyStatements(
  locale: Locale,
  sellerId: string,
  filter: StatementFilter,
): Promise<StatementPage> {
  const path = myStatementsPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/statements', {
        params: {
          path: { sellerId },
          query: {
            ...(filter.month !== undefined && { month: filter.month }),
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.overdue !== undefined && { overdue: filter.overdue }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

/** The store's adjustments waiting for its next statement: claim credits and corrections. */
export async function loadMyWaitingAdjustments(
  locale: Locale,
  sellerId: string,
): Promise<Adjustment[]> {
  const path = myStatementsPath(sellerId);
  const api = await signedInApi(locale, path);
  const { items } = await orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/statement-adjustments', {
        params: { path: { sellerId }, query: { waiting: 'true', limit: 100 } },
      }),
    ),
  );
  return items;
}

export const loadMyStatement = cache(
  async (locale: Locale, sellerId: string, statementId: string): Promise<StatementDetail> => {
    const path = myStatementPath(sellerId, statementId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/sellers/{sellerId}/statements/{statementId}', {
            params: { path: { sellerId, statementId } },
          }),
        ),
      ),
    );
  },
);
