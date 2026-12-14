/**
 * Pure helpers for the public catalog pages: their paths, the hreflang alternates built from the
 * API's per-language addresses, and the words search engines read (descriptions, structured
 * data, the sitemap). Nothing here touches Next.js, so the unit tests cover it.
 */
import { type Locale, routing } from '@/i18n/routing';
import type { components } from '@/lib/api/schema';

export type CategoryNode = components['schemas']['Category'];
export type CategoryChild = components['schemas']['CategoryChild'];
export type CategoryDetails = components['schemas']['CategoryDetails'];
export type PublicProduct = components['schemas']['Product'];
export type ProductSummary = components['schemas']['ProductSummary'];
export type BrandSummary = components['schemas']['Brand'];
export type BrandDetails = components['schemas']['BrandDetails'];

export const publicCategoryPath = (slug?: string): string =>
  slug === undefined ? '/categories' : `/categories/${slug}`;
export const publicProductPath = (slug?: string): string =>
  slug === undefined ? '/products' : `/products/${slug}`;
export const publicBrandPath = (slug?: string): string =>
  slug === undefined ? '/brands' : `/brands/${slug}`;
export const searchPath = (): string => '/search';

/** A `[slug]` segment as the router hands it over: percent-encoded Arabic letters become letters. */
export function slugParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** The locale-prefixed path with letters outside ASCII percent-encoded, as metadata and sitemaps want it. */
export const localizedUrlPath = (locale: string, path: string): string =>
  path === '/' ? `/${locale}` : `/${locale}${encodeURI(path)}`;

export interface PageAlternates {
  readonly canonical?: string;
  /** hreflang links by language code, plus `x-default`. */
  readonly languages: Record<string, string>;
}

/**
 * The alternates of a page whose address differs per language (`slugs` from the API): one
 * hreflang link per language that has text, `x-default` the default language's, and the page's
 * own canonical address.
 */
export function alternatesFor(
  locale: Locale,
  slugs: Readonly<Record<string, string>>,
  pathOf: (slug: string) => string,
): PageAlternates {
  const languages: Record<string, string> = {};
  for (const code of routing.locales) {
    const slug = slugs[code];
    if (slug !== undefined) languages[code] = localizedUrlPath(code, pathOf(slug));
  }
  const fallback = languages[routing.defaultLocale] ?? Object.values(languages)[0];
  if (fallback !== undefined) languages['x-default'] = fallback;
  const own = slugs[locale];
  return {
    ...(own !== undefined && { canonical: localizedUrlPath(locale, pathOf(own)) }),
    languages,
  };
}

/** For a page found at the same path in every language. */
export function staticAlternates(locale: Locale, path: string): PageAlternates {
  return alternatesFor(
    locale,
    Object.fromEntries(routing.locales.map((code) => [code, path])),
    (same) => same,
  );
}

const MAX_DESCRIPTION_LENGTH = 160;

/** The start of a text for the meta description: one line, cut at a word, never mid-word. */
export function metaDescription(text: string | null | undefined): string | undefined {
  if (text === null || text === undefined) return undefined;
  const plain = text.replaceAll(/\s+/g, ' ').trim();
  if (plain === '') return undefined;
  if (plain.length <= MAX_DESCRIPTION_LENGTH) return plain;
  const cut = plain.slice(0, MAX_DESCRIPTION_LENGTH - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > MAX_DESCRIPTION_LENGTH / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A description's paragraphs: blank lines or line breaks separate them; empty ones vanish. */
export function paragraphs(text: string | null | undefined): string[] {
  if (text === null || text === undefined) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

const GTIN_LENGTHS = new Set([8, 12, 13, 14]);

/** schema.org Product data for the page, so search engines read the product the way the page shows it. */
export function productJsonLd(product: PublicProduct, url: string): Record<string, unknown> {
  const gtin =
    product.barcode !== null && GTIN_LENGTHS.has(product.barcode.length)
      ? { [`gtin${String(product.barcode.length)}`]: product.barcode }
      : {};
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url,
    inLanguage: product.language,
    category: product.category.name,
    ...(product.description !== null && { description: product.description }),
    ...(product.images.length > 0 && { image: product.images.map((image) => image.url) }),
    ...(product.brand !== null && { brand: { '@type': 'Brand', name: product.brand.name } }),
    ...(product.manufacturer !== null && {
      manufacturer: { '@type': 'Organization', name: product.manufacturer.name },
    }),
    ...gtin,
  };
}

export interface Crumb {
  readonly name: string;
  /** Absent on the current page. */
  readonly url?: string;
}

export function breadcrumbJsonLd(crumbs: readonly Crumb[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      ...(crumb.url !== undefined && { item: crumb.url }),
    })),
  };
}

/** JSON for a `<script type="application/ld+json">`: `<` escaped, so no name can close the tag. */
export const jsonLdScript = (data: unknown): string =>
  JSON.stringify(data).replaceAll('<', '\\u003c');

type Query = Record<string, string | string[] | undefined>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The page's `cursor`, when it looks like one; anything else means the first page. */
export function cursorParam(query: Query): string | undefined {
  const value = query.cursor;
  const first = (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
  return UUID.test(first) ? first.toLowerCase() : undefined;
}

export const withCursor = (path: string, cursor: string): string =>
  `${path}?cursor=${encodeURIComponent(cursor)}`;

export interface SitemapEntry {
  readonly url: string;
  readonly alternates: { readonly languages: Record<string, string> };
}

/**
 * Sitemap rows for pages that exist per language: one row per language the entity has text in,
 * each naming every language's address, so search engines pair them.
 */
export function sitemapEntries(
  base: string,
  pathsByLanguage: ReadonlyMap<string, Readonly<Partial<Record<Locale, string>>>>,
): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const paths of pathsByLanguage.values()) {
    const languages: Record<string, string> = {};
    for (const code of routing.locales) {
      const path = paths[code];
      if (path !== undefined) languages[code] = `${base}${localizedUrlPath(code, path)}`;
    }
    for (const url of Object.values(languages)) entries.push({ url, alternates: { languages } });
  }
  return entries;
}
