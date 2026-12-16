import 'server-only';
import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { loadPublicProductsByIds } from '@/lib/seller/server';
import {
  type CandidateOffer,
  type DeskQuoteFilter,
  deskQuotePath,
  deskQuoteQuery,
  deskQuotesPath,
  type ItemName,
  myQuotePath,
  myQuotesPath,
  newQuoteRequestPath,
  type QuoteProduct,
  type QuoteRequest,
  type QuoteRequestFilter,
  quoteRequestPath,
  quotesPath,
  type SellerQuote,
  type SellerQuoteDetail,
  type SellerQuoteFilter,
} from './forms';

export interface QuoteRequestPage {
  readonly items: QuoteRequest[];
  readonly nextCursor: string | null;
}

export interface SellerQuotePage {
  readonly items: SellerQuote[];
  readonly nextCursor: string | null;
}

/** Turns the API's 404 (another organization's request, another store's quote, or none) into the not-found page. */
async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

/**
 * Whether the `quotes` switch is on: asking, answering and accepting are offered only then, while
 * every request and quote stays readable. An API that does not answer hides them.
 */
export const quotesEnabled = cache(async (locale: Locale): Promise<boolean> => {
  try {
    const api = await serverApi({ lang: locale });
    const { data } = await api.GET('/v1/features');
    return data?.quotes === true;
  } catch {
    return false;
  }
});

// The buyer

/** The organization's requests, newest first, open or closed. */
export async function loadQuoteRequests(
  locale: Locale,
  organizationId: string,
  filter: QuoteRequestFilter,
): Promise<QuoteRequestPage> {
  const path = quotesPath(organizationId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/organizations/{organizationId}/quote-requests', {
        params: {
          path: { organizationId },
          query: {
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

/** One request with every store's quote; React's cache shares it between the metadata and the page. */
export const loadQuoteRequest = cache(
  async (locale: Locale, organizationId: string, requestId: string): Promise<QuoteRequest> => {
    const path = quoteRequestPath(organizationId, requestId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/organizations/{organizationId}/quote-requests/{requestId}', {
            params: { path: { organizationId, requestId } },
          }),
        ),
      ),
    );
  },
);

/**
 * The offers of every store that sells the products to a governorate, in the API's ranking per
 * product: what decides which stores a buyer may ask. A product nobody sells there adds nothing.
 */
export async function loadCandidateOffers(
  locale: Locale,
  organizationId: string,
  productIds: readonly string[],
  regionCode: string,
): Promise<CandidateOffer[]> {
  await signedInApi(locale, newQuoteRequestPath(organizationId));
  const api = await serverApi({ lang: locale });
  const lists = await Promise.all(
    productIds.map((productId) =>
      unwrap(api.GET('/v1/offers', { params: { query: { productId, regionCode } } })),
    ),
  );
  return lists.flatMap(({ offers }) =>
    offers.map((offer) => ({ productId: offer.productId, seller: offer.seller })),
  );
}

/**
 * The names of a request's items in the page's language, each with its pack written out: from the
 * catalog while the product is published (with the pack unit's name), else as the request
 * recorded it. Keyed by the item's id.
 */
export async function loadItemNames(
  locale: Locale,
  items: readonly {
    readonly id: string;
    readonly productId: string;
    readonly product: QuoteProduct | null;
  }[],
): Promise<Map<string, ItemName>> {
  const [products, format, t] = await Promise.all([
    loadPublicProductsByIds(
      locale,
      items.map((item) => item.productId),
    ),
    getFormatter({ locale }),
    getTranslations({ locale, namespace: 'quotes.card' }),
  ]);
  const pack = (quantity: number, unit: string) =>
    `${format.number(quantity, 'integer')} ${unit}`.trim();
  return new Map(
    items.map((item) => {
      const summary = products.get(item.productId);
      const recorded = item.product;
      return [
        item.id,
        {
          name: summary?.name ?? recorded?.name ?? t('unknownProduct'),
          language: summary?.language ?? recorded?.language ?? locale,
          pack:
            summary?.pack !== undefined && summary.pack !== null
              ? pack(summary.pack.quantity, summary.pack.unitName)
              : recorded !== null && recorded.packQuantity !== null
                ? pack(recorded.packQuantity, recorded.packUnitCode ?? '')
                : undefined,
        },
      ];
    }),
  );
}

// The store's team

/** The store's quotes, newest first, by status. */
export async function loadMyQuotes(
  locale: Locale,
  sellerId: string,
  filter: SellerQuoteFilter,
): Promise<SellerQuotePage> {
  const path = myQuotesPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/quotes', {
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

/** The store's quote with its offers on the products and its fee to the governorate. */
export const loadMyQuote = cache(
  async (locale: Locale, sellerId: string, quoteId: string): Promise<SellerQuoteDetail> => {
    const path = myQuotePath(sellerId, quoteId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/sellers/{sellerId}/quotes/{quoteId}', {
            params: { path: { sellerId, quoteId } },
          }),
        ),
      ),
    );
  },
);

// Staff

/** Every request, newest first: open or closed, from one buyer, or sent to one store. */
export async function loadDeskQuoteRequests(
  locale: Locale,
  filter: DeskQuoteFilter,
): Promise<QuoteRequestPage> {
  const path = deskQuotesPath();
  await requireStaff(locale, path);
  const api = await serverApi({ lang: locale });
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/quote-requests', { params: { query: deskQuoteQuery(filter) } })),
  );
}

export const loadDeskQuoteRequest = cache(
  async (locale: Locale, requestId: string): Promise<QuoteRequest> => {
    const path = deskQuotePath(requestId);
    await requireStaff(locale, path);
    const api = await serverApi({ lang: locale });
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/admin/quote-requests/{requestId}', { params: { path: { requestId } } }),
        ),
      ),
    );
  },
);
