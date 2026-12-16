import type { MetadataRoute } from 'next';
import { type Locale, routing } from '@/i18n/routing';
import { apiBaseUrl } from '@/lib/api/base-url';
import { createApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import {
  publicBrandPath,
  publicCategoryPath,
  publicProductPath,
  sitemapEntries,
  staticAlternates,
} from '@/lib/catalog/public';
import { webUrl } from '@/lib/web-url';

/** Rendered per request from the live catalog; there is no API at build time. */
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 100;
/** Well under the 50,000 rows a sitemap file may hold; a split into several files comes with the volume. */
const MAX_PRODUCTS = 5000;

type Addresses = Map<string, Partial<Record<Locale, string>>>;

const remember = (addresses: Addresses, id: string, locale: Locale, path: string) => {
  const paths = addresses.get(id) ?? {};
  paths[locale] = path;
  addresses.set(id, paths);
};

/**
 * Every public page in every language it has text in, each row naming its alternates. Built
 * without a session: the catalog is public, and the result is the same for everyone.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = webUrl() ?? 'http://localhost:3001';
  const categories: Addresses = new Map();
  const brands: Addresses = new Map();
  const products: Addresses = new Map();

  for (const locale of routing.locales) {
    const api = createApiClient({ baseUrl: apiBaseUrl(), lang: locale });
    const brandList = await unwrap(api.GET('/v1/catalog/brands'));
    for (const brand of brandList.brands) {
      if (brand.language === locale) {
        remember(brands, brand.id, locale, publicBrandPath(brand.slug));
      }
    }
    const tree = await unwrap(api.GET('/v1/catalog/categories'));
    for (const category of tree.categories) {
      // A category shown in a fallback language has no address in this one.
      if (category.language === locale) {
        remember(categories, category.id, locale, publicCategoryPath(category.slug));
      }
      for (const child of category.children) {
        if (child.language === locale) {
          remember(categories, child.id, locale, publicCategoryPath(child.slug));
        }
      }
    }
    let cursor: string | undefined;
    let seen = 0;
    do {
      const page = await unwrap(
        api.GET('/v1/catalog/products', {
          params: { query: { limit: PAGE_SIZE, ...(cursor !== undefined && { cursor }) } },
        }),
      );
      for (const product of page.products) {
        if (product.language === locale) {
          remember(products, product.id, locale, publicProductPath(product.slug));
        }
      }
      seen += page.products.length;
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined && seen < MAX_PRODUCTS);
  }

  const fixed = ['/', publicCategoryPath(), publicProductPath(), publicBrandPath()].flatMap(
    (path) =>
      routing.locales.map((locale) => {
        const alternates = staticAlternates(locale, path);
        return {
          url: `${base}${alternates.canonical ?? `/${locale}${path}`}`,
          alternates: {
            languages: Object.fromEntries(
              Object.entries(alternates.languages).map(([code, href]) => [code, `${base}${href}`]),
            ),
          },
        };
      }),
  );
  return [
    ...fixed,
    ...sitemapEntries(base, categories),
    ...sitemapEntries(base, brands),
    ...sitemapEntries(base, products),
  ];
}
