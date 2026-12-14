import { describe, expect, it } from 'vitest';
import { offerCopyFromEvent, productCopyFromEvent, termCopyFromEvent } from './copies.js';

const productPayload = {
  productId: '019b1a2c-0000-7000-8000-000000000001',
  status: 'published',
  deleted: false,
  categoryId: '019b1a2c-0000-7000-8000-000000000002',
  brandId: null,
  manufacturerId: null,
  barcode: '6221234000011',
  packQuantity: 20,
  packUnitCode: 'tablet',
  dispensingClass: 'otc',
  storageClass: 'ambient',
  taxCategory: 'exempt',
  speciesCodes: ['dog', 'dog', 'cat'],
  ingredients: [
    { ingredientId: '019b1a2c-0000-7000-8000-000000000003', strength: '50 mg' },
    { ingredientId: '019b1a2c-0000-7000-8000-000000000003', strength: null },
  ],
  images: ['product-images/a.jpg', 'product-images/b.jpg'],
  publishedAt: '2026-12-14T10:00:00.000Z',
  translations: {
    ar: { name: 'دورنتال', slug: 'دورنتال', description: null },
    en: { name: 'Drontal', slug: 'drontal', description: 'A dewormer.' },
  },
};

describe('productCopyFromEvent', () => {
  it('keeps what a document needs, once per species and ingredient, with the main image', () => {
    const copy = productCopyFromEvent(productPayload, 3);
    expect(copy).toMatchObject({
      productId: productPayload.productId,
      status: 'published',
      imageKey: 'product-images/a.jpg',
      speciesCodes: ['dog', 'cat'],
      ingredientIds: ['019b1a2c-0000-7000-8000-000000000003'],
      sequenceNumber: 3,
    });
    expect(copy?.publishedAt?.toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(copy?.translations).toEqual([
      { languageCode: 'ar', name: 'دورنتال', slug: 'دورنتال', description: null },
      { languageCode: 'en', name: 'Drontal', slug: 'drontal', description: 'A dewormer.' },
    ]);
  });

  it('refuses a payload that is not a product, or a sequence below one', () => {
    expect(productCopyFromEvent({ productId: 'x' }, 1)).toBeUndefined();
    expect(productCopyFromEvent({ ...productPayload, status: 'gone' }, 1)).toBeUndefined();
    expect(productCopyFromEvent(productPayload, 0)).toBeUndefined();
  });
});

describe('termCopyFromEvent', () => {
  it('reads a term with its text in every language', () => {
    const copy = termCopyFromEvent(
      {
        kind: 'category',
        termId: '019b1a2c-0000-7000-8000-000000000010',
        code: null,
        parentId: null,
        level: 1,
        position: 2,
        deleted: false,
        translations: {
          ar: { name: 'فئة', slug: 'فئة' },
          en: { name: 'Category', slug: 'category' },
        },
      },
      5,
    );
    expect(copy).toMatchObject({ kind: 'category', position: 2, sequenceNumber: 5 });
    expect(copy?.translations).toHaveLength(2);
  });

  it('refuses an unknown kind', () => {
    expect(
      termCopyFromEvent(
        {
          kind: 'colour',
          termId: '019b1a2c-0000-7000-8000-000000000010',
          code: null,
          parentId: null,
          position: null,
          deleted: false,
          translations: {},
        },
        1,
      ),
    ).toBeUndefined();
  });
});

describe('offerCopyFromEvent', () => {
  const payload = {
    offerId: '019b1a2c-0000-7000-8000-000000000020',
    productId: productPayload.productId,
    sellerId: '019b1a2c-0000-7000-8000-000000000021',
    status: 'active',
    unitPrice: '120.00',
    inStock: true,
    sellable: true,
    regionCodes: ['EG-C', 'EG-ALX', 'EG-C'],
    seller: { name: 'Nile', status: 'active', score: 70 },
  };

  it('keeps the price, the stock, the score and the governorates, sorted and unique', () => {
    expect(offerCopyFromEvent(payload, 4)).toMatchObject({
      sellable: true,
      inStock: true,
      sellerScore: 70,
      regionCodes: ['EG-ALX', 'EG-C'],
      sequenceNumber: 4,
    });
    expect(offerCopyFromEvent(payload, 4)?.unitPrice.toJSON()).toBe('120.00');
  });

  it('is not sellable without a governorate, and refuses a price that is not money', () => {
    expect(offerCopyFromEvent({ ...payload, regionCodes: [] }, 1)).toMatchObject({
      sellable: false,
      regionCodes: [],
    });
    expect(offerCopyFromEvent({ ...payload, sellable: false }, 1)?.sellable).toBe(false);
    expect(offerCopyFromEvent({ ...payload, unitPrice: 'free' }, 1)).toBeUndefined();
    expect(offerCopyFromEvent({ ...payload, seller: null }, 1)?.sellerScore).toBe(50);
  });
});
