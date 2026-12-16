import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import {
  type Claim,
  type ClaimDetail,
  type ClaimFilter,
  claimPath,
  claimQuery,
  claimsPath,
  type DeskClaimFilter,
  deskClaimPath,
  deskClaimsPath,
  myClaimPath,
  myClaimsPath,
} from './forms';

export interface ClaimPage {
  readonly items: Claim[];
  readonly nextCursor: string | null;
}

/** Turns the API's 404 (another organization's or store's claim, or none) into the not-found page. */
async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

// The buyer

/** The organization's claims, newest first, by status or for one order. */
export async function loadClaims(
  locale: Locale,
  organizationId: string,
  filter: ClaimFilter,
): Promise<ClaimPage> {
  const path = claimsPath(organizationId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/organizations/{organizationId}/claims', {
        params: { path: { organizationId }, query: claimQuery(filter) },
      }),
    ),
  );
}

/**
 * Every claim on one order, for its page and the claim form (an order has few lines, so few
 * claims: the pages are read to the end).
 */
export async function loadOrderClaims(
  locale: Locale,
  organizationId: string,
  orderId: string,
): Promise<Claim[]> {
  const claims: Claim[] = [];
  let cursor: string | undefined;
  do {
    const page = await loadClaims(locale, organizationId, {
      orderId,
      ...(cursor !== undefined && { cursor }),
    });
    claims.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return claims;
}

export const loadClaim = cache(
  async (locale: Locale, organizationId: string, claimId: string): Promise<ClaimDetail> => {
    const path = claimPath(organizationId, claimId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/organizations/{organizationId}/claims/{claimId}', {
            params: { path: { organizationId, claimId } },
          }),
        ),
      ),
    );
  },
);

// The store's team

export async function loadMyClaims(
  locale: Locale,
  sellerId: string,
  filter: ClaimFilter,
): Promise<ClaimPage> {
  const path = myClaimsPath(sellerId);
  const api = await signedInApi(locale, path);
  // A store reads its claims by status only.
  const query = claimQuery({
    ...(filter.status !== undefined && { status: filter.status }),
    ...(filter.cursor !== undefined && { cursor: filter.cursor }),
  });
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/claims', {
        params: { path: { sellerId }, query },
      }),
    ),
  );
}

export const loadMyClaim = cache(
  async (locale: Locale, sellerId: string, claimId: string): Promise<ClaimDetail> => {
    const path = myClaimPath(sellerId, claimId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/sellers/{sellerId}/claims/{claimId}', {
            params: { path: { sellerId, claimId } },
          }),
        ),
      ),
    );
  },
);

// Staff

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

/** Every claim, newest first: by status, store or organization, or those left unanswered. */
export async function loadDeskClaims(locale: Locale, filter: DeskClaimFilter): Promise<ClaimPage> {
  const path = deskClaimsPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/claims', { params: { query: claimQuery(filter) } })),
  );
}

export const loadDeskClaim = cache(
  async (locale: Locale, claimId: string): Promise<ClaimDetail> => {
    const path = deskClaimPath(claimId);
    const api = await staffApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(unwrap(api.GET('/v1/admin/claims/{claimId}', { params: { path: { claimId } } }))),
    );
  },
);
