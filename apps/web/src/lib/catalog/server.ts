import 'server-only';
import { parseCsvTable } from '@vet/csv';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import {
  type CatalogProduct,
  type CatalogTerm,
  catalogPath,
  type Language,
  type ProductFilter,
  productsPath,
  type TermFilter,
  type TermKind,
  termsPath,
} from './forms';
import { IMPORT_TARGETS, type ImportTarget } from './csv';
import {
  type DuplicateFilter,
  type DuplicatePair,
  duplicatesPath,
  type ImageFetch,
  type ImageFetchFilter,
  imageFetchesPath,
  type ProductRequest,
  requestPath,
  requestsPath,
  type StaffRequestFilter,
} from './ops';

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

/** The API's 404 becomes the not-found page: a wrong or old id is a dead link, not a failure. */
export async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

/** The platform's active languages, in display order: one editor column each. */
export async function loadLanguages(locale: Locale): Promise<Language[]> {
  const api = await serverApi({ lang: locale });
  const { languages } = await unwrap(api.GET('/v1/languages'));
  return languages;
}

export async function loadTerms(
  locale: Locale,
  kind: TermKind,
  filter: TermFilter = {},
): Promise<CatalogTerm[]> {
  const path = termsPath(kind);
  const api = await staffApi(locale, path);
  const { terms } = await orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/admin/catalog/terms/{kind}', { params: { path: { kind }, query: filter } }),
    ),
  );
  return terms;
}

export async function loadTerm(locale: Locale, kind: TermKind, id: string): Promise<CatalogTerm> {
  const path = termsPath(kind, `/${id}`);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(api.GET('/v1/admin/catalog/terms/{kind}/{id}', { params: { path: { kind, id } } })),
    ),
  );
}

export interface ProductPage {
  readonly products: CatalogProduct[];
  readonly nextCursor: string | null;
}

/** One page of the admin product list, newest first; `nextCursor` is the `cursor` of the next page. */
export async function loadProducts(locale: Locale, filter: ProductFilter): Promise<ProductPage> {
  const path = productsPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/catalog/products', { params: { query: filter } })),
  );
}

export async function loadProduct(locale: Locale, id: string): Promise<CatalogProduct> {
  const path = productsPath(`/${id}`);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(unwrap(api.GET('/v1/admin/catalog/products/{id}', { params: { path: { id } } }))),
  );
}

/** What the product form offers in its selects and boxes. */
export interface ProductOptions {
  readonly categories: CatalogTerm[];
  readonly brands: CatalogTerm[];
  readonly manufacturers: CatalogTerm[];
  readonly species: CatalogTerm[];
  readonly packUnits: CatalogTerm[];
  readonly ingredients: CatalogTerm[];
  readonly taxCategories: string[];
}

export async function loadProductOptions(locale: Locale): Promise<ProductOptions> {
  const path = catalogPath();
  const api = await staffApi(locale, path);
  const terms = (kind: TermKind) =>
    orSignIn(
      locale,
      path,
      unwrap(api.GET('/v1/admin/catalog/terms/{kind}', { params: { path: { kind } } })),
    ).then((result) => result.terms);
  const [categories, brands, manufacturers, species, packUnits, ingredients, taxRates] =
    await Promise.all([
      terms('categories'),
      terms('brands'),
      terms('manufacturers'),
      terms('species'),
      terms('pack-units'),
      terms('active-ingredients'),
      orSignIn(locale, path, unwrap(api.GET('/v1/admin/tax-rates'))),
    ]);
  return {
    categories,
    brands,
    manufacturers,
    species,
    packUnits,
    ingredients,
    taxCategories: taxRates.categories.map((category) => category.taxCategory),
  };
}

// Operations: duplicates, product requests, picture fetches

export interface DuplicatePage {
  readonly pairs: DuplicatePair[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

/** One page of lookalike pairs, best score first. */
export async function loadDuplicates(
  locale: Locale,
  filter: DuplicateFilter,
): Promise<DuplicatePage> {
  const path = duplicatesPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/admin/catalog/duplicates', {
        params: {
          query: {
            ...(filter.productId !== undefined && { productId: filter.productId }),
            ...(filter.minScore !== undefined && { minScore: filter.minScore }),
            ...(filter.page !== undefined && { page: filter.page }),
          },
        },
      }),
    ),
  );
}

export interface RequestPage {
  readonly requests: ProductRequest[];
  readonly nextCursor: string | null;
}

/** One page of the sellers' product requests, newest first. */
export async function loadProductRequests(
  locale: Locale,
  filter: StaffRequestFilter,
): Promise<RequestPage> {
  const path = requestsPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/catalog/product-requests', { params: { query: filter } })),
  );
}

export const loadProductRequest = cache(
  async (locale: Locale, requestId: string): Promise<ProductRequest> => {
    const path = requestPath(requestId);
    const api = await staffApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/admin/catalog/product-requests/{id}', {
            params: { path: { id: requestId } },
          }),
        ),
      ),
    );
  },
);

export interface ImageFetchPage {
  readonly fetches: ImageFetch[];
  readonly nextCursor: string | null;
}

/** One page of the pictures the import left for the worker, newest first. */
export async function loadImageFetches(
  locale: Locale,
  filter: ImageFetchFilter,
): Promise<ImageFetchPage> {
  const path = imageFetchesPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/catalog/image-fetches', { params: { query: filter } })),
  );
}

/**
 * Each import target's template header, read from the API's own template files, so the browser
 * can map a differently named sheet onto it. A target whose template cannot be read is left out:
 * its file then goes as it is.
 */
export async function loadImportColumns(
  locale: Locale,
): Promise<Partial<Record<ImportTarget, string[]>>> {
  const api = await serverApi({ lang: locale });
  const header = async (target: ImportTarget): Promise<string[] | undefined> => {
    try {
      const text = await unwrap(
        target === 'products'
          ? api.GET('/v1/admin/catalog/exports/products', {
              params: { query: { template: 'true' } },
              parseAs: 'text',
            })
          : api.GET('/v1/admin/catalog/exports/terms/{kind}', {
              params: { path: { kind: target }, query: { template: 'true' } },
              parseAs: 'text',
            }),
      );
      const columns = parseCsvTable(text).columns;
      return columns.length === 0 ? undefined : [...columns];
    } catch {
      return undefined;
    }
  };
  const entries = await Promise.all(
    IMPORT_TARGETS.map(async (target) => [target, await header(target)] as const),
  );
  const columns: Partial<Record<ImportTarget, string[]>> = {};
  for (const [target, value] of entries) if (value !== undefined) columns[target] = value;
  return columns;
}
