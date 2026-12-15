import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { isApiError, unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import type { ProductSummary } from '@/lib/catalog/public';
import type { SearchProduct } from '@/lib/search/params';
import type {
  OfferFilter,
  Seller,
  SellerMember,
  SellerOffer,
  SellerStatusChange,
} from '@/lib/sellers/forms';
import {
  myOfferPath,
  myOffersPath,
  myRequestPath,
  myRequestsPath,
  type ProductRequest,
  type RequestFilter,
  SELLER_AREA_PATH,
  SELLER_AREA_SECTIONS,
  sellerAreaPath,
} from './forms';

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

// Offers

export interface OfferPage {
  readonly offers: SellerOffer[];
  readonly nextCursor: string | null;
}

/** One page of the store's offers, newest first. */
export async function loadMyOffers(
  locale: Locale,
  sellerId: string,
  filter: OfferFilter,
): Promise<OfferPage> {
  const path = myOffersPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/offers', {
        params: {
          path: { sellerId },
          query: {
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.productId !== undefined && { productId: filter.productId }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

/** Whether the store has an offer that is not withdrawn: the overview's second step. */
export async function hasLiveOffer(locale: Locale, sellerId: string): Promise<boolean> {
  const api = await serverApi({ lang: locale });
  const pages = await Promise.all(
    (['active', 'paused'] as const).map((status) =>
      unwrap(
        api.GET('/v1/sellers/{sellerId}/offers', {
          params: { path: { sellerId }, query: { status, limit: 1 } },
        }),
      ),
    ),
  );
  return pages.some((page) => page.offers.length > 0);
}

/** One offer of the store, for its page and metadata alike; an unknown id is the not-found page. */
export const loadMyOffer = cache(
  async (locale: Locale, sellerId: string, offerId: string): Promise<SellerOffer> => {
    const path = myOfferPath(sellerId, offerId);
    const api = await signedInApi(locale, path);
    try {
      return await orSignIn(
        locale,
        path,
        unwrap(
          api.GET('/v1/sellers/{sellerId}/offers/{offerId}', {
            params: { path: { sellerId, offerId } },
          }),
        ),
      );
    } catch (error) {
      if (isApiError(error) && error.problem.status === 404) notFound();
      throw error;
    }
  },
);

/**
 * The published products the offers point at, by id, in the page's language; one that is no
 * longer published is absent, and the page names it as unknown. Call it after the page's own
 * load, which has already checked who is asking.
 */
export async function loadPublicProductsByIds(
  locale: Locale,
  ids: Iterable<string>,
): Promise<Map<string, ProductSummary>> {
  const unique = [...new Set(ids)];
  const products = new Map<string, ProductSummary>();
  if (unique.length === 0) return products;
  const api = await serverApi({ lang: locale });
  for (let start = 0; start < unique.length; start += 100) {
    const page = await unwrap(
      api.GET('/v1/catalog/products', {
        params: { query: { ids: unique.slice(start, start + 100).join(','), limit: 100 } },
      }),
    );
    for (const product of page.products) products.set(product.id, product);
  }
  return products;
}

/** Published products matching words or a barcode, the way buyers find them, for the offer form's picker. */
export async function findPublishedProducts(
  locale: Locale,
  q: string | undefined,
): Promise<SearchProduct[]> {
  const api = await serverApi({ lang: locale });
  const result = await unwrap(
    api.GET('/v1/search', {
      params: { query: { limit: 20, ...(q !== undefined && q !== '' && { q }) } },
    }),
  );
  return result.products;
}

// Product requests

export interface RequestPage {
  readonly requests: ProductRequest[];
  readonly nextCursor: string | null;
}

/** One page of the store's product requests, newest first. */
export async function loadMyRequests(
  locale: Locale,
  sellerId: string,
  filter: RequestFilter,
): Promise<RequestPage> {
  const path = myRequestsPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/product-requests', {
        params: {
          path: { sellerId },
          query: {
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

/** One request of the store; an unknown id is the not-found page. */
export const loadMyRequest = cache(
  async (locale: Locale, sellerId: string, requestId: string): Promise<ProductRequest> => {
    const path = myRequestPath(sellerId, requestId);
    const api = await signedInApi(locale, path);
    try {
      return await orSignIn(
        locale,
        path,
        unwrap(
          api.GET('/v1/sellers/{sellerId}/product-requests/{id}', {
            params: { path: { sellerId, id: requestId } },
          }),
        ),
      );
    } catch (error) {
      if (isApiError(error) && error.problem.status === 404) notFound();
      throw error;
    }
  },
);
