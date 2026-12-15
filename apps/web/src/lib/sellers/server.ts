import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import type { CatalogProduct } from '@/lib/catalog/forms';
import { orNotFound } from '@/lib/catalog/server';
import {
  type OfferFilter,
  offersPath,
  searchAdminPath,
  type Seller,
  type SellerFilter,
  type SellerMember,
  type SellerOffer,
  sellerPath,
  sellersPath,
  type SellerStatusChange,
  type StopWords,
  type SynonymGroup,
} from './forms';

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

const sellerParams = (sellerId: string) => ({ params: { path: { sellerId } } });

// Sellers

export interface SellerPage {
  readonly sellers: Seller[];
  readonly nextCursor: string | null;
}

/** One page of sellers, newest first; `nextCursor` is the `cursor` of the next page. */
export async function loadSellers(locale: Locale, filter: SellerFilter): Promise<SellerPage> {
  const path = sellersPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/sellers', { params: { query: filter } })),
  );
}

/** The seller for its pages and their metadata alike (React's cache makes it one request). */
export const loadSeller = cache(async (locale: Locale, sellerId: string): Promise<Seller> => {
  const path = sellerPath(sellerId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(unwrap(api.GET('/v1/admin/sellers/{sellerId}', sellerParams(sellerId)))),
  );
});

/** Every status change of a seller, oldest first, with the reasons staff gave. */
export async function loadStatusChanges(
  locale: Locale,
  sellerId: string,
): Promise<SellerStatusChange[]> {
  const path = sellerPath(sellerId);
  const api = await staffApi(locale, path);
  const { changes } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/sellers/{sellerId}/status-changes', sellerParams(sellerId))),
  );
  return changes;
}

export async function loadMembers(locale: Locale, sellerId: string): Promise<SellerMember[]> {
  const path = sellerPath(sellerId);
  const api = await staffApi(locale, path);
  const { members } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/sellers/{sellerId}/members', sellerParams(sellerId))),
  );
  return members;
}

/**
 * Store names by id, for lists that show whose offer a row is. Call it after the page's own
 * load, which has already checked who is asking; an unknown id is absent.
 */
export async function loadSellerNames(
  locale: Locale,
  ids: Iterable<string>,
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  const api = await serverApi({ lang: locale });
  const sellers = await Promise.all(
    unique.map((sellerId) =>
      unwrap(api.GET('/v1/admin/sellers/{sellerId}', sellerParams(sellerId))).then(
        (seller) => [sellerId, seller.name] as const,
        () => undefined,
      ),
    ),
  );
  return new Map(sellers.filter((entry) => entry !== undefined));
}

// Offers

export interface OfferPage {
  readonly offers: SellerOffer[];
  readonly nextCursor: string | null;
}

/** The offer list's query without the seller, which is the route's own parameter. */
const offerQuery = (filter: OfferFilter) => ({
  ...(filter.status !== undefined && { status: filter.status }),
  ...(filter.productId !== undefined && { productId: filter.productId }),
  ...(filter.cursor !== undefined && { cursor: filter.cursor }),
});

/** One page of a seller's offers, newest first. */
export async function loadSellerOffers(
  locale: Locale,
  sellerId: string,
  filter: OfferFilter,
): Promise<OfferPage> {
  const path = sellerPath(sellerId, '/offers');
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      // Operations staff read offers through `/v1/admin/offers`; a seller's own admin routes are admin-only.
      api.GET('/v1/admin/offers', {
        params: { query: { ...offerQuery(filter), sellerId } },
      }),
    ),
  );
}

/** One page of every seller's offers, newest first. */
export async function loadOffers(locale: Locale, filter: OfferFilter): Promise<OfferPage> {
  const path = offersPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/admin/offers', {
        params: {
          query: {
            ...offerQuery(filter),
            ...(filter.sellerId !== undefined && { sellerId: filter.sellerId }),
          },
        },
      }),
    ),
  );
}

export const loadOffer = cache(
  async (locale: Locale, sellerId: string, offerId: string): Promise<SellerOffer> => {
    const path = sellerPath(sellerId, `/offers/${offerId}`);
    const api = await staffApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        // Operations staff read one offer through `/v1/admin/offers/{offerId}`; the seller's own
        // admin routes are admin-only. The page's address names the seller too, so they must agree.
        unwrap(
          api.GET('/v1/admin/offers/{offerId}', {
            params: { path: { offerId } },
          }),
        ).then((offer) => {
          if (offer.sellerId !== sellerId) notFound();
          return offer;
        }),
      ),
    );
  },
);

/**
 * The products offers point at, by id, a deleted one included so an old offer still names it.
 * Call it after the page's own load, which has already checked who is asking.
 */
export async function loadProductsByIds(
  locale: Locale,
  ids: Iterable<string>,
): Promise<Map<string, CatalogProduct>> {
  const unique = [...new Set(ids)];
  const products = new Map<string, CatalogProduct>();
  if (unique.length === 0) return products;
  const api = await serverApi({ lang: locale });
  for (let start = 0; start < unique.length; start += 100) {
    const page = await unwrap(
      api.GET('/v1/admin/catalog/products', {
        params: {
          query: {
            ids: unique.slice(start, start + 100).join(','),
            includeDeleted: 'true',
            limit: 100,
          },
        },
      }),
    );
    for (const product of page.products) products.set(product.id, product);
  }
  return products;
}

/** Published products matching a piece of a name or a barcode, for the offer form's picker. */
export async function searchPublishedProducts(
  locale: Locale,
  q: string | undefined,
): Promise<CatalogProduct[]> {
  const api = await serverApi({ lang: locale });
  const { products } = await unwrap(
    api.GET('/v1/admin/catalog/products', {
      params: {
        query: { status: 'published', limit: 20, ...(q !== undefined && q !== '' && { q }) },
      },
    }),
  );
  return products;
}

// Search lexicon

export async function loadStopWords(locale: Locale, language: string): Promise<StopWords> {
  const path = searchAdminPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/search/stop-words/{language}', { params: { path: { language } } })),
  );
}

export async function loadSynonyms(locale: Locale, language: string): Promise<SynonymGroup[]> {
  const path = searchAdminPath();
  const api = await staffApi(locale, path);
  const { groups } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/search/synonyms', { params: { query: { language } } })),
  );
  return groups;
}
