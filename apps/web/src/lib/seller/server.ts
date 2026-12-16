import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { isApiError, unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import type { Seller, SellerMember, SellerStatusChange } from '@/lib/sellers/forms';
import { SELLER_AREA_PATH, SELLER_AREA_SECTIONS, sellerAreaPath } from './forms';

export type SellerInvite = components['schemas']['SellerInvite'];

const sellerParams = (sellerId: string) => ({ params: { path: { sellerId } } });

/** The stores the signed-in person is on the team of; one request per render. */
const mySellers = cache(async (locale: Locale): Promise<Seller[]> => {
  const api = await serverApi({ lang: locale });
  const { sellers } = await unwrap(api.GET('/v1/sellers'));
  return sellers;
});

export async function loadMySellers(locale: Locale): Promise<Seller[]> {
  await signedInApi(locale, SELLER_AREA_PATH);
  return orSignIn(locale, SELLER_AREA_PATH, mySellers(locale));
}

/**
 * For the header of a signed-in person: whether they are on any store's team. The API's refusal
 * (a token it no longer accepts) only hides the link; the page they asked for deals with it.
 */
export async function onSellerTeam(locale: Locale): Promise<boolean> {
  try {
    return (await mySellers(locale)).length > 0;
  } catch {
    return false;
  }
}

/**
 * The store for its layout and pages alike (React's cache makes it one request per render).
 * People outside its team get the API's 404, which becomes the not-found page.
 */
export const loadMySeller = cache(async (locale: Locale, sellerId: string): Promise<Seller> => {
  const path = sellerAreaPath(sellerId);
  const api = await signedInApi(locale, path);
  try {
    return await orSignIn(
      locale,
      path,
      unwrap(api.GET('/v1/sellers/{sellerId}', sellerParams(sellerId))),
    );
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
});

/** Every status change of the store, oldest first, with the reasons staff gave. */
export async function loadMyStatusChanges(
  locale: Locale,
  sellerId: string,
): Promise<SellerStatusChange[]> {
  const path = sellerAreaPath(sellerId);
  const api = await signedInApi(locale, path);
  const { changes } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/sellers/{sellerId}/status-changes', sellerParams(sellerId))),
  );
  return changes;
}

export async function loadMyMembers(locale: Locale, sellerId: string): Promise<SellerMember[]> {
  const path = sellerAreaPath(sellerId, SELLER_AREA_SECTIONS.team);
  const api = await signedInApi(locale, path);
  const { members } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/sellers/{sellerId}/members', sellerParams(sellerId))),
  );
  return members;
}

/** Owners only: the API answers 403 for members, so the page asks only for owners. */
export async function loadMyInvites(locale: Locale, sellerId: string): Promise<SellerInvite[]> {
  const path = sellerAreaPath(sellerId, SELLER_AREA_SECTIONS.team);
  const api = await signedInApi(locale, path);
  const { invites } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/sellers/{sellerId}/invites', sellerParams(sellerId))),
  );
  return invites;
}
