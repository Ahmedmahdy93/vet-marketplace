import { describe, expect, it } from 'vitest';
import { assertMergeable, mergedProductDiff, planMerge, survivorDiff } from './merge.js';
import type { Product, ProductImage } from './product.js';

function image(id: string, position: number): ProductImage {
  return {
    id,
    storageKey: `product-images/2026/12/${id}.jpg`,
    contentType: 'image/jpeg',
    sizeBytes: 10,
    position,
    createdAt: new Date('2026-12-15T00:00:00Z'),
  };
}

function product(overrides: Partial<Product>): Product {
  return {
    id: 'a',
    categoryId: 'cat',
    brandId: null,
    manufacturerId: null,
    barcode: null,
    packQuantity: null,
    packUnitCode: null,
    dispensingClass: 'otc',
    storageClass: 'ambient',
    taxCategory: 'standard',
    status: 'draft',
    publishedAt: null,
    version: 1,
    createdAt: new Date('2026-12-15T00:00:00Z'),
    updatedAt: new Date('2026-12-15T00:00:00Z'),
    updatedBy: null,
    deletedAt: null,
    mergedIntoId: null,
    translations: [],
    speciesCodes: [],
    ingredients: [],
    images: [],
    ...overrides,
  };
}

describe('planMerge', () => {
  it('fills only what the survivor lacks and keeps its own values', () => {
    const survivor = product({
      id: 'a',
      brandId: 'bayer',
      barcode: null,
      packQuantity: null,
      translations: [
        { languageCode: 'en', name: 'Vitamin E', description: null, slug: 'vitamin-e' },
      ],
      speciesCodes: ['dog'],
      ingredients: [{ ingredientId: 'vit-e', strength: '200 mg' }],
      images: [image('i1', 0)],
    });
    const duplicate = product({
      id: 'b',
      brandId: 'other',
      manufacturerId: 'maker',
      barcode: '6221000000013',
      packQuantity: 100,
      packUnitCode: 'ml',
      translations: [
        {
          languageCode: 'en',
          name: 'Vitamin E 100ml',
          description: 'A supplement.',
          slug: 'vitamin-e-100ml',
        },
        { languageCode: 'ar', name: 'فيتامين هـ', description: 'مكمل.', slug: 'فيتامين-ه' },
      ],
      speciesCodes: ['cat', 'dog'],
      ingredients: [
        { ingredientId: 'vit-e', strength: '100 mg' },
        { ingredientId: 'selenium', strength: null },
      ],
      images: [image('i3', 1), image('i2', 0)],
    });
    expect(planMerge(survivor, duplicate)).toEqual({
      fill: {
        manufacturerId: 'maker',
        barcode: '6221000000013',
        packQuantity: 100,
        packUnitCode: 'ml',
      },
      translations: [
        { languageCode: 'en', name: 'Vitamin E', description: 'A supplement.', slug: 'vitamin-e' },
        { languageCode: 'ar', name: 'فيتامين هـ', description: 'مكمل.', slug: 'فيتامين-ه' },
      ],
      speciesCodes: ['dog', 'cat'],
      ingredients: [
        { ingredientId: 'vit-e', strength: '200 mg' },
        { ingredientId: 'selenium', strength: null },
      ],
      imageIds: ['i2', 'i3'],
    });
  });

  it('changes nothing when the survivor already has everything, and respects the image cap', () => {
    const full = product({
      id: 'a',
      barcode: '1',
      brandId: 'b',
      manufacturerId: 'm',
      packQuantity: 1,
      packUnitCode: 'box',
      translations: [{ languageCode: 'en', name: 'A', description: 'd', slug: 'a' }],
      speciesCodes: ['dog'],
      images: Array.from({ length: 7 }, (_, at) => image(`s${String(at)}`, at)),
    });
    const duplicate = product({
      id: 'b',
      barcode: '2',
      packQuantity: 5,
      packUnitCode: 'ml',
      translations: [{ languageCode: 'en', name: 'B', description: 'e', slug: 'b' }],
      speciesCodes: ['dog'],
      images: [image('d1', 0), image('d2', 1)],
    });
    expect(planMerge(full, duplicate)).toEqual({
      fill: {},
      translations: [],
      speciesCodes: undefined,
      ingredients: undefined,
      imageIds: ['d1'],
    });
    // A half pack on the survivor is never completed from the duplicate.
    expect(planMerge(product({ packQuantity: 3, packUnitCode: null }), duplicate).fill).toEqual({
      barcode: '2',
    });
  });

  it('refuses a self merge and a draft keeping a published duplicate', () => {
    const a = product({ id: 'a' });
    expect(() => {
      assertMergeable(a, a);
    }).toThrow(expect.objectContaining({ code: 'catalog.merge_same_product' }));
    const published = product({ id: 'b', status: 'published', publishedAt: new Date() });
    expect(() => {
      assertMergeable(a, published);
    }).toThrow(expect.objectContaining({ code: 'catalog.merge_target_draft' }));
    expect(() => {
      assertMergeable(published, a);
    }).not.toThrow();
    expect(() => {
      assertMergeable({ ...a, status: 'published' }, published);
    }).not.toThrow();
  });

  it('describes both sides for the audit log', () => {
    const before = product({
      id: 'b',
      barcode: '2',
      translations: [{ languageCode: 'en', name: 'B', description: null, slug: 'b' }],
    });
    const deletedAt = new Date('2026-12-15T12:00:00Z');
    const after = product({
      id: 'b',
      barcode: '2',
      deletedAt,
      mergedIntoId: 'a',
      translations: [],
    });
    const diff = mergedProductDiff(before, after);
    expect(diff.changedFields).toEqual([
      'translations.en.name',
      'translations.en.slug',
      'deletedAt',
      'mergedIntoId',
    ]);
    expect(diff.after).toMatchObject({ deletedAt: deletedAt.toISOString(), mergedIntoId: 'a' });
    const survivor = survivorDiff(product({ id: 'a' }), product({ id: 'a', barcode: '2' }), 'b');
    expect(survivor.changedFields).toEqual(['barcode', 'mergedFrom']);
    expect(survivor.after).toEqual({ barcode: '2', mergedFrom: 'b' });
  });
});
