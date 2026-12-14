import 'server-only';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import type {
  BrandDetails,
  BrandSummary,
  CategoryDetails,
  CategoryNode,
  ProductSummary,
  PublicProduct,
} from './public';
import { orNotFound } from './server';

/** Top-level categories with their sub-categories, in the page's language. */
export async function loadCategoryTree(locale: Locale): Promise<CategoryNode[]> {
  const api = await serverApi({ lang: locale });
  const { categories } = await unwrap(api.GET('/v1/catalog/categories'));
  return categories;
}

/**
 * One category by its address in the page's language, current or old (the page redirects when
 * `slug` differs from what it asked for). Cached per request: the metadata and the page share one call.
 */
export const loadCategory = cache(
  async (locale: Locale, slug: string): Promise<CategoryDetails> => {
    const api = await serverApi({ lang: locale });
    return orNotFound(
      unwrap(api.GET('/v1/catalog/categories/{slug}', { params: { path: { slug } } })),
    );
  },
);

export interface PublicProductPage {
  readonly products: ProductSummary[];
  readonly nextCursor: string | null;
}

export interface PublicProductFilter {
  readonly categoryId?: string;
  readonly cursor?: string;
}

/** One page of published products, newest first. */
export async function loadPublicProducts(
  locale: Locale,
  filter: PublicProductFilter,
): Promise<PublicProductPage> {
  const api = await serverApi({ lang: locale });
  return unwrap(api.GET('/v1/catalog/products', { params: { query: filter } }));
}

/** One published product by its address in the page's language, current or old; cached per request. */
export const loadPublicProduct = cache(
  async (locale: Locale, slug: string): Promise<PublicProduct> => {
    const api = await serverApi({ lang: locale });
    return orNotFound(
      unwrap(api.GET('/v1/catalog/products/{slug}', { params: { path: { slug } } })),
    );
  },
);

/** Every brand, sorted by name in the page's language. */
export async function loadBrands(locale: Locale): Promise<BrandSummary[]> {
  const api = await serverApi({ lang: locale });
  const { brands } = await unwrap(api.GET('/v1/catalog/brands'));
  return brands;
}

/** One brand by its address in the page's language, current or old; cached per request. */
export const loadBrand = cache(async (locale: Locale, slug: string): Promise<BrandDetails> => {
  const api = await serverApi({ lang: locale });
  return orNotFound(unwrap(api.GET('/v1/catalog/brands/{slug}', { params: { path: { slug } } })));
});
