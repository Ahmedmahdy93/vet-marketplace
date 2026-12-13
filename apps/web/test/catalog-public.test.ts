import { describe, expect, it } from 'vitest';
import type { Problem } from '../src/lib/api/problem';
import {
  csvContentType,
  exportPath,
  importErrors,
  isImportTarget,
  productExportParams,
  productExportQuery,
  templateHref,
  termExportParams,
} from '../src/lib/catalog/csv';
import {
  alternatesFor,
  breadcrumbJsonLd,
  cursorParam,
  jsonLdScript,
  localizedUrlPath,
  metaDescription,
  paragraphs,
  productJsonLd,
  publicCategoryPath,
  publicProductPath,
  type PublicProduct,
  sitemapEntries,
  slugParam,
  staticAlternates,
  withCursor,
} from '../src/lib/catalog/public';

const CURSOR = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8e';

function product(overrides: Partial<PublicProduct> = {}): PublicProduct {
  return {
    id: CURSOR,
    name: 'Drontal Plus',
    slug: 'drontal-plus',
    language: 'en',
    image: null,
    category: { id: 'c1', name: 'Over-the-counter care', slug: 'over-the-counter-care' },
    brand: { id: 'b1', name: 'Bayer', slug: 'bayer' },
    pack: { quantity: 20, unitCode: 'tablet', unitName: 'Tablet' },
    speciesCodes: ['dog'],
    description: 'A dewormer.\n\nFor dogs.',
    slugs: { ar: 'درونتال-بلس', en: 'drontal-plus' },
    manufacturer: { id: 'm1', name: 'Elanco' },
    barcode: '4007221043188',
    dispensingClass: 'otc',
    storageClass: 'ambient',
    species: [{ code: 'dog', name: 'Dogs' }],
    ingredients: [{ id: 'i1', name: 'Praziquantel', strength: '50 mg' }],
    images: [{ id: 'img1', url: 'https://files.example/a.jpg' }],
    publishedAt: '2026-12-08T10:00:00.000Z',
    ...overrides,
  };
}

describe('public catalog pages', () => {
  it('builds the paths and decodes the router segment', () => {
    expect(publicCategoryPath()).toBe('/categories');
    expect(publicProductPath('درونتال-بلس')).toBe('/products/درونتال-بلس');
    expect(slugParam('%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84')).toBe('درونتال');
    expect(slugParam('drontal-plus')).toBe('drontal-plus');
    expect(slugParam('%E0%A4%A')).toBe('%E0%A4%A');
    expect(localizedUrlPath('ar', '/')).toBe('/ar');
    expect(localizedUrlPath('ar', '/products/درونتال')).toBe(
      '/ar/products/%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84',
    );
  });

  it('makes hreflang alternates from the addresses per language', () => {
    const alternates = alternatesFor(
      'en',
      { ar: 'درونتال-بلس', en: 'drontal-plus', fr: 'drontal' },
      publicProductPath,
    );
    expect(alternates).toEqual({
      canonical: '/en/products/drontal-plus',
      languages: {
        ar: '/ar/products/%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84-%D8%A8%D9%84%D8%B3',
        en: '/en/products/drontal-plus',
        'x-default': '/ar/products/%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84-%D8%A8%D9%84%D8%B3',
      },
    });
    // English only: x-default falls back to the one address there is, and the Arabic page has no canonical.
    expect(alternatesFor('ar', { en: 'only-english' }, publicProductPath)).toEqual({
      languages: { en: '/en/products/only-english', 'x-default': '/en/products/only-english' },
    });
    expect(staticAlternates('ar', '/categories')).toEqual({
      canonical: '/ar/categories',
      languages: { ar: '/ar/categories', en: '/en/categories', 'x-default': '/ar/categories' },
    });
  });

  it('cuts the meta description at a word and splits paragraphs', () => {
    expect(metaDescription(null)).toBeUndefined();
    expect(metaDescription('  \n ')).toBeUndefined();
    expect(metaDescription('Short  text\nhere')).toBe('Short text here');
    const long = metaDescription(`${'word '.repeat(40)}end`);
    expect(long?.length).toBeLessThanOrEqual(160);
    expect(long?.endsWith('word…')).toBe(true);
    expect(paragraphs('A dewormer.\n\n  For dogs.  \n')).toEqual(['A dewormer.', 'For dogs.']);
    expect(paragraphs(null)).toEqual([]);
  });

  it('writes schema.org product data with the GTIN of the barcode length', () => {
    const data = productJsonLd(product(), 'https://shop.example/en/products/drontal-plus');
    expect(data).toMatchObject({
      '@type': 'Product',
      name: 'Drontal Plus',
      gtin13: '4007221043188',
      brand: { '@type': 'Brand', name: 'Bayer' },
      manufacturer: { '@type': 'Organization', name: 'Elanco' },
      image: ['https://files.example/a.jpg'],
      category: 'Over-the-counter care',
    });
    const bare = productJsonLd(
      product({
        barcode: '1234567',
        brand: null,
        manufacturer: null,
        images: [],
        description: null,
      }),
      'u',
    );
    expect(bare).not.toHaveProperty('gtin7');
    expect(bare).not.toHaveProperty('brand');
    expect(bare).not.toHaveProperty('image');
    expect(bare).not.toHaveProperty('description');
    expect(jsonLdScript({ name: '</script><b>' })).toBe('{"name":"\\u003c/script>\\u003cb>"}');
    expect(breadcrumbJsonLd([{ name: 'Home', url: 'https://x/ar' }, { name: 'Here' }])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x/ar' },
        { '@type': 'ListItem', position: 2, name: 'Here' },
      ],
    });
  });

  it('reads the page cursor and builds sitemap rows per language', () => {
    expect(cursorParam({ cursor: CURSOR.toUpperCase() })).toBe(CURSOR);
    expect(cursorParam({ cursor: 'nope' })).toBeUndefined();
    expect(cursorParam({})).toBeUndefined();
    expect(withCursor('/products', CURSOR)).toBe(`/products?cursor=${CURSOR}`);
    const rows = sitemapEntries(
      'https://shop.example',
      new Map([
        ['p1', { ar: '/products/درونتال', en: '/products/drontal' }],
        ['p2', { en: '/products/english-only' }],
      ]),
    );
    expect(rows).toEqual([
      {
        url: 'https://shop.example/ar/products/%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84',
        alternates: {
          languages: {
            ar: 'https://shop.example/ar/products/%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84',
            en: 'https://shop.example/en/products/drontal',
          },
        },
      },
      {
        url: 'https://shop.example/en/products/drontal',
        alternates: {
          languages: {
            ar: 'https://shop.example/ar/products/%D8%AF%D8%B1%D9%88%D9%86%D8%AA%D8%A7%D9%84',
            en: 'https://shop.example/en/products/drontal',
          },
        },
      },
      {
        url: 'https://shop.example/en/products/english-only',
        alternates: { languages: { en: 'https://shop.example/en/products/english-only' } },
      },
    ]);
  });
});

describe('CSV screens', () => {
  it('knows the targets and the export links', () => {
    expect(isImportTarget('products')).toBe(true);
    expect(isImportTarget('pack-units')).toBe(true);
    expect(isImportTarget('offers')).toBe(false);
    expect(exportPath('products')).toBe('/admin/catalog/exports/products');
    expect(templateHref('active-ingredients')).toBe(
      '/admin/catalog/exports/terms/active-ingredients?template=true',
    );
    expect(
      exportPath('products', productExportQuery({ status: 'draft', q: 'bay', cursor: CURSOR })),
    ).toBe('/admin/catalog/exports/products?status=draft&q=bay');
    expect(csvContentType('application/vnd.ms-excel')).toBe('application/vnd.ms-excel');
    expect(csvContentType('')).toBe('text/csv');
    expect(csvContentType('application/octet-stream')).toBe('text/csv');
  });

  it('forwards only the export parameters the API knows', () => {
    const params = new URLSearchParams({
      status: 'published',
      categoryId: CURSOR.toUpperCase(),
      brandId: 'not-a-uuid',
      speciesCode: 'dog',
      missingLanguage: 'en',
      q: ' bayer ',
      languages: 'ar,en',
      template: 'true',
      cursor: CURSOR,
      lang: 'en',
    });
    expect(productExportParams(params)).toEqual({
      status: 'published',
      categoryId: CURSOR,
      speciesCode: 'dog',
      missingLanguage: 'en',
      q: 'bayer',
      languages: 'ar,en',
      template: 'true',
    });
    expect(
      productExportParams(new URLSearchParams({ status: 'gone', languages: 'arabic' })),
    ).toEqual({});
    expect(termExportParams(new URLSearchParams({ languages: 'en', q: 'x' }))).toEqual({
      languages: 'en',
    });
  });

  it('turns the import problem into table rows by row and column', () => {
    const problem: Problem = {
      status: 422,
      code: 'catalog.import_invalid',
      errors: [
        {
          pointer: '/rows/12/category',
          code: 'catalog.unknown_reference',
          detail: 'Unknown category',
        },
        { pointer: '/rows/3/barcode', code: 'catalog.barcode_taken', detail: 'Taken' },
        { pointer: '/rows/3/name_ar', code: 'validation.required', detail: 'Required' },
        { code: 'catalog.import_too_large', detail: 'Too many rows' },
      ],
    };
    expect(importErrors(problem)).toEqual([
      { row: 3, column: 'barcode', code: 'catalog.barcode_taken', message: 'Taken' },
      { row: 3, column: 'name_ar', code: 'validation.required', message: 'Required' },
      {
        row: 12,
        column: 'category',
        code: 'catalog.unknown_reference',
        message: 'Unknown category',
      },
      {
        row: undefined,
        column: undefined,
        code: 'catalog.import_too_large',
        message: 'Too many rows',
      },
    ]);
    expect(importErrors({ status: 503, code: 'uploads.storage_unavailable' })).toEqual([]);
  });
});
