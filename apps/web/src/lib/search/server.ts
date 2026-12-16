import 'server-only';
import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import {
  cleanListingHref,
  type ListingParams,
  parseListingParams,
  type SearchQuery,
  type SearchResult,
} from './params';

/**
 * A page's listing parameters from its query string. A query the filter form sent with empty
 * fields first redirects to the clean address, so shared links and the back button stay tidy.
 */
export function listingParams(
  locale: Locale,
  path: string,
  query: Record<string, string | string[] | undefined>,
): ListingParams {
  const params = parseListingParams(query);
  const clean = cleanListingHref(path, query, params);
  if (clean !== undefined) redirect({ href: clean, locale });
  return params;
}

/** One page of products from GET /v1/search: the words, the filters, the offers per governorate and the facets. */
export async function searchProducts(locale: Locale, query: SearchQuery): Promise<SearchResult> {
  const api = await serverApi({ lang: locale });
  return unwrap(api.GET('/v1/search', { params: { query } }));
}
