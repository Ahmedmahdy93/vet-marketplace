/**
 * The storefront's product lists (search results, category and brand pages) share one set of
 * query parameters and one call to GET /v1/search. This file turns a page's query string into
 * typed parameters and back into addresses, and builds the API query. Nothing here touches
 * Next.js, so the unit tests cover it.
 */
import type { components, operations } from '@/lib/api/schema';

export type SearchResult = components['schemas']['SearchResult'];
export type SearchFacets = components['schemas']['SearchFacets'];
export type SearchProduct = SearchResult['products'][number];
/** How many offers pass for a product, the lowest price among them and whether any has stock. */
export type OfferSummary = SearchProduct['offers'];
export type SearchQuery = NonNullable<operations['search.find']['parameters']['query']>;

export const SORTS = ['relevance', 'price_asc', 'price_desc', 'newest'] as const;
export type Sort = (typeof SORTS)[number];

export interface ListingParams {
  /** The words typed, at most MAX_QUERY_LENGTH characters. */
  readonly q?: string;
  readonly categoryId?: string;
  readonly brandId?: string;
  readonly speciesCode?: string;
  /** Only products with an offer that passes (in the governorate, when one is chosen). */
  readonly available: boolean;
  readonly minPrice?: string;
  readonly maxPrice?: string;
  readonly sort?: Sort;
  /** From 1. */
  readonly page: number;
}

/** What the page fixes before the query string: a category page's category, a brand page's brand. */
export interface ListingContext {
  readonly regionCode?: string | undefined;
  readonly categoryId?: string | undefined;
  readonly brandId?: string | undefined;
  readonly limit?: number | undefined;
}

type Query = Record<string, string | string[] | undefined>;

export const MAX_QUERY_LENGTH = 120;
export const MAX_PAGE = 100;
export const PAGE_SIZE = 24;

/** The query string names, short so addresses stay readable. */
export const PARAM = {
  q: 'q',
  category: 'category',
  brand: 'brand',
  species: 'species',
  available: 'available',
  min: 'min',
  max: 'max',
  sort: 'sort',
  page: 'page',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SPECIES_CODE = /^[a-z0-9_]{1,32}$/;
/** A price bound in pounds with at most two decimals, as the API's Money strings. */
const PRICE = /^\d{1,13}(?:\.\d{1,2})?$/;

function first(query: Query, name: string): string | undefined {
  const value = query[name];
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

const uuid = (value: string | undefined): string | undefined =>
  value !== undefined && UUID.test(value) ? value.toLowerCase() : undefined;

const priceBound = (value: string | undefined): string | undefined =>
  value !== undefined && PRICE.test(value) ? value : undefined;

/** Whole piastres of a price bound, for comparing two bounds without floats. */
function piastres(amount: string): bigint {
  const [pounds = '0', fraction = ''] = amount.split('.');
  return BigInt(`${pounds}${fraction.padEnd(2, '0')}`);
}

const isSort = (value: string | undefined): value is Sort =>
  value !== undefined && (SORTS as readonly string[]).includes(value);

/** The page's query string as typed parameters; anything malformed is dropped rather than refused. */
export function parseListingParams(query: Query): ListingParams {
  const q = first(query, PARAM.q)?.slice(0, MAX_QUERY_LENGTH).trim();
  const categoryId = uuid(first(query, PARAM.category));
  const brandId = uuid(first(query, PARAM.brand));
  const species = first(query, PARAM.species);
  const speciesCode = species !== undefined && SPECIES_CODE.test(species) ? species : undefined;
  let minPrice = priceBound(first(query, PARAM.min));
  let maxPrice = priceBound(first(query, PARAM.max));
  if (minPrice !== undefined && maxPrice !== undefined && piastres(minPrice) > piastres(maxPrice)) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  const sortValue = first(query, PARAM.sort);
  const pageValue = first(query, PARAM.page);
  const page =
    pageValue !== undefined && /^\d{1,3}$/.test(pageValue)
      ? Math.min(Math.max(Number(pageValue), 1), MAX_PAGE)
      : 1;
  return {
    ...(q !== undefined && q !== '' && { q }),
    ...(categoryId !== undefined && { categoryId }),
    ...(brandId !== undefined && { brandId }),
    ...(speciesCode !== undefined && { speciesCode }),
    available: first(query, PARAM.available) === '1',
    ...(minPrice !== undefined && { minPrice }),
    ...(maxPrice !== undefined && { maxPrice }),
    ...(isSort(sortValue) && { sort: sortValue }),
    page,
  };
}

/** The address of a listing with these parameters: defaults are left out, so plain pages keep plain addresses. */
export function listingHref(path: string, params: Partial<ListingParams>): string {
  const search = new URLSearchParams();
  if (params.q !== undefined && params.q !== '') search.set(PARAM.q, params.q);
  if (params.categoryId !== undefined) search.set(PARAM.category, params.categoryId);
  if (params.brandId !== undefined) search.set(PARAM.brand, params.brandId);
  if (params.speciesCode !== undefined) search.set(PARAM.species, params.speciesCode);
  if (params.available === true) search.set(PARAM.available, '1');
  if (params.minPrice !== undefined) search.set(PARAM.min, params.minPrice);
  if (params.maxPrice !== undefined) search.set(PARAM.max, params.maxPrice);
  if (params.sort !== undefined) search.set(PARAM.sort, params.sort);
  if (params.page !== undefined && params.page > 1) search.set(PARAM.page, String(params.page));
  const encoded = search.toString();
  return encoded === '' ? path : `${path}?${encoded}`;
}

const KNOWN_PARAMS = new Set<string>(Object.values(PARAM));

/**
 * The clean address of a listing whose query string came from the filter form: empty fields
 * (`?brand=&min=`), defaults (`page=1`) and malformed values are left out, and anything the
 * listing does not know (such as campaign tags) is kept. Undefined when the address is already
 * clean, so pages redirect only when it helps.
 */
export function cleanListingHref(
  path: string,
  query: Query,
  params: ListingParams,
): string | undefined {
  const canonical = new URL(listingHref(path, params), 'http://localhost');
  const extra = new URLSearchParams();
  let dirty = false;
  for (const [name, value] of Object.entries(query)) {
    const raw = Array.isArray(value) ? value[0] : value;
    if (raw === undefined) continue;
    if (!KNOWN_PARAMS.has(name)) {
      extra.append(name, raw);
      continue;
    }
    const kept = canonical.searchParams.get(name);
    if (kept === null || (kept !== raw && kept !== raw.trim())) dirty = true;
  }
  if (!dirty) return undefined;
  for (const [name, value] of extra) canonical.searchParams.append(name, value);
  return `${canonical.pathname}${canonical.search}`;
}

export const withPage = (path: string, params: ListingParams, page: number): string =>
  listingHref(path, { ...params, page });

/** The same words without any filter, sort or page: the "clear filters" link. */
export const withoutFilters = (path: string, params: ListingParams): string =>
  listingHref(path, params.q === undefined ? {} : { q: params.q });

/** How many filters narrow the list, for the filter button's badge. */
export function activeFilterCount(params: ListingParams): number {
  return [
    params.categoryId,
    params.brandId,
    params.speciesCode,
    params.available ? 'available' : undefined,
    params.minPrice,
    params.maxPrice,
  ].filter((value) => value !== undefined).length;
}

/**
 * The GET /v1/search query for a page. A category page fixes its category unless the query
 * narrows to a sub-category; a brand page's brand always wins over the query.
 */
export function apiQuery(params: ListingParams, context: ListingContext = {}): SearchQuery {
  const categoryId = params.categoryId ?? context.categoryId;
  const brandId = context.brandId ?? params.brandId;
  return {
    ...(params.q !== undefined && { q: params.q }),
    ...(categoryId !== undefined && { categoryId }),
    ...(brandId !== undefined && { brandId }),
    ...(params.speciesCode !== undefined && { speciesCode: params.speciesCode }),
    ...(context.regionCode !== undefined && { regionCode: context.regionCode }),
    ...(params.available && { availability: 'available' as const }),
    ...(params.minPrice !== undefined && { minPrice: params.minPrice }),
    ...(params.maxPrice !== undefined && { maxPrice: params.maxPrice }),
    ...(params.sort !== undefined && { sort: params.sort }),
    page: params.page,
    limit: context.limit ?? PAGE_SIZE,
  };
}

/** A gap in the page numbers. */
export const GAP = null;

/**
 * The page numbers to link: the first, the last, the current one and its neighbours, with a
 * gap (null) where numbers are skipped. Empty for a single page.
 */
export function pageNumbers(page: number, pageCount: number): (number | null)[] {
  if (pageCount <= 1) return [];
  const wanted = new Set<number>([1, pageCount]);
  for (let n = page - 1; n <= page + 1; n += 1) if (n >= 1 && n <= pageCount) wanted.add(n);
  const numbers = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  let previous = 0;
  for (const n of numbers) {
    if (n - previous === 2) out.push(previous + 1);
    else if (n - previous > 2) out.push(GAP);
    out.push(n);
    previous = n;
  }
  return out;
}

export interface FacetOption {
  readonly value: string;
  readonly name: string;
  readonly count: number;
}

/**
 * A facet as select options. The API counts facets within the current result, so a chosen value
 * that the narrowed result no longer lists is kept, with no count, until the person clears it.
 */
export function facetOptions<T extends { readonly name: string; readonly count: number }>(
  entries: readonly T[],
  valueOf: (entry: T) => string,
  selected: string | undefined,
  selectedName: string,
): FacetOption[] {
  const options = entries.map((entry) => ({
    value: valueOf(entry),
    name: entry.name,
    count: entry.count,
  }));
  if (selected !== undefined && !options.some((option) => option.value === selected)) {
    options.unshift({ value: selected, name: selectedName, count: 0 });
  }
  return options;
}
