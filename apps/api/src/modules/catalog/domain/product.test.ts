import { describe, expect, it } from 'vitest';
import {
  diffProducts,
  flattenProduct,
  missingProductLanguages,
  type Product,
  productEventPayload,
  publishGaps,
} from './product.js';

const arabic: Product['translations'][number] = {
  languageCode: 'ar',
  name: 'فيتامين',
  description: 'للكلاب',
  slug: 'فيتامين',
};

const product: Product = {
  id: '019b0000-0000-7000-8000-000000000010',
  categoryId: '019b0000-0000-7000-8000-000000000001',
  brandId: null,
  manufacturerId: null,
  barcode: '6221000000013',
  packQuantity: 100,
  packUnitCode: 'ml',
  dispensingClass: 'otc',
  storageClass: 'ambient',
  taxCategory: 'standard',
  status: 'draft',
  publishedAt: null,
  version: 1,
  createdAt: new Date('2026-12-08T10:00:00Z'),
  updatedAt: new Date('2026-12-08T10:00:00Z'),
  updatedBy: null,
  deletedAt: null,
  mergedIntoId: null,
  translations: [
    arabic,
    { languageCode: 'en', name: 'Vitamin', description: null, slug: 'vitamin' },
  ],
  speciesCodes: ['dog', 'cat'],
  ingredients: [{ ingredientId: '019b0000-0000-7000-8000-000000000020', strength: '200 mg' }],
  images: [],
};

describe('publishGaps', () => {
  it('lists the missing publish fields by JSON pointer', () => {
    expect(publishGaps(product, ['ar', 'en']).map((gap) => gap.pointer)).toEqual([
      '/translations/en/description',
    ]);
    expect(
      publishGaps({ ...product, packQuantity: null, packUnitCode: null }, ['ar']).map(
        (gap) => gap.pointer,
      ),
    ).toEqual(['/packQuantity', '/packUnitCode']);
    expect(publishGaps(product, ['ar', 'fr']).map((gap) => gap.pointer)).toEqual([
      '/translations/fr/name',
      '/translations/fr/description',
    ]);
    expect(publishGaps(product, ['ar'])).toEqual([]);
  });

  it('names the required languages without a row', () => {
    expect(missingProductLanguages(product, ['ar', 'en', 'fr'])).toEqual(['fr']);
  });
});

describe('diffProducts', () => {
  it('flattens lists and translations, so the audit log shows what changed', () => {
    const flat = flattenProduct(product);
    expect(flat).toMatchObject({
      speciesCodes: 'cat,dog',
      ingredients: '019b0000-0000-7000-8000-000000000020 200 mg',
      images: '',
      'translations.en.name': 'Vitamin',
      'translations.en.description': null,
    });
    const changed: Product = {
      ...product,
      status: 'published',
      speciesCodes: ['dog'],
      translations: [
        arabic,
        { languageCode: 'en', name: 'Vitamin E', description: 'For dogs', slug: 'vitamin' },
      ],
    };
    const diff = diffProducts(product, changed);
    expect(diff.changedFields).toEqual([
      'status',
      'speciesCodes',
      'translations.en.name',
      'translations.en.description',
    ]);
    expect(diff.before).toEqual({
      status: 'draft',
      speciesCodes: 'cat,dog',
      'translations.en.name': 'Vitamin',
      'translations.en.description': null,
    });
    expect(diff.after['translations.en.description']).toBe('For dogs');
    expect(diffProducts(product, product).changedFields).toEqual([]);
  });
});

describe('productEventPayload', () => {
  it('carries ids, codes and the text in every language', () => {
    expect(productEventPayload(product, false)).toEqual({
      productId: product.id,
      status: 'draft',
      deleted: false,
      mergedIntoId: null,
      categoryId: product.categoryId,
      brandId: null,
      manufacturerId: null,
      barcode: '6221000000013',
      packQuantity: 100,
      packUnitCode: 'ml',
      dispensingClass: 'otc',
      storageClass: 'ambient',
      taxCategory: 'standard',
      speciesCodes: ['dog', 'cat'],
      ingredients: [{ ingredientId: '019b0000-0000-7000-8000-000000000020', strength: '200 mg' }],
      images: [],
      publishedAt: null,
      translations: {
        ar: { name: 'فيتامين', slug: 'فيتامين', description: 'للكلاب' },
        en: { name: 'Vitamin', slug: 'vitamin', description: null },
      },
    });
  });
});
