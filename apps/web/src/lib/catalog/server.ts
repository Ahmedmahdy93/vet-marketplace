import 'server-only';
import { notFound } from 'next/navigation';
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
