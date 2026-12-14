import { fallbackOrder } from '@vet/i18n';
import { describe, expect, it } from 'vitest';
import type { ProductCopy, TermCopy } from './copies.js';
import { buildDocuments, TermIndex } from './document.js';

const term = (
  kind: TermCopy['kind'],
  termId: string,
  translations: Record<string, string>,
  extra: Partial<TermCopy> = {},
): TermCopy => ({
  termId,
  kind,
  code: null,
  parentId: null,
  position: null,
  deleted: false,
  sequenceNumber: 1,
  translations: Object.entries(translations).map(([languageCode, name]) => ({
    languageCode,
    name,
    slug: null,
  })),
  ...extra,
});

const terms = new TermIndex([
  term('category', 'care', { ar: 'العناية بدون وصفة', en: 'Over-the-counter care' }),
  term('category', 'dewormers', { ar: 'طاردات الديدان', en: 'Dewormers' }, { parentId: 'care' }),
  term('brand', 'bayer', { ar: 'باير', en: 'Bayer' }),
  term('species', 'dog', { ar: 'كلاب' }, { code: 'dog' }),
  term('pack_unit', 'tablet', { ar: 'قرص', en: 'tablet' }, { code: 'tablet' }),
  term('active_ingredient', 'praz', { ar: 'برازيكوانتيل', en: 'Praziquantel' }),
]);

const product: ProductCopy = {
  productId: 'p1',
  status: 'published',
  deleted: false,
  categoryId: 'dewormers',
  brandId: 'bayer',
  manufacturerId: null,
  barcode: '6221234000011',
  packQuantity: 20,
  packUnitCode: 'tablet',
  dispensingClass: 'otc',
  storageClass: 'ambient',
  imageKey: null,
  publishedAt: new Date('2026-12-14T10:00:00Z'),
  sequenceNumber: 2,
  translations: [
    { languageCode: 'ar', name: 'دورنتال بلس', slug: 'دورنتال-بلس', description: 'طارد ديدان' },
    { languageCode: 'en', name: 'Drontal Plus', slug: 'drontal-plus', description: null },
  ],
  speciesCodes: ['dog'],
  ingredientIds: ['praz'],
};

const orderFor = (language: string) => fallbackOrder(language, 'ar', ['ar', 'en']);

describe('buildDocuments', () => {
  it('names the terms in the document language, falling back to Arabic', () => {
    const documents = buildDocuments(product, terms, orderFor);
    expect(documents).toHaveLength(2);
    expect(documents[0]).toMatchObject({
      languageCode: 'ar',
      name: 'دورنتال بلس',
      brandName: 'باير',
      categoryNames: 'العناية بدون وصفة طاردات الديدان',
      speciesNames: 'كلاب',
      ingredientNames: 'برازيكوانتيل',
      packText: '20 قرص',
      barcode: '6221234000011',
    });
    expect(documents[1]).toMatchObject({
      languageCode: 'en',
      categoryNames: 'Over-the-counter care Dewormers',
      speciesNames: 'كلاب',
      packText: '20 tablet',
      description: null,
    });
  });

  it('builds nothing for a draft or a deleted product, and copes with unknown terms', () => {
    expect(buildDocuments({ ...product, status: 'draft' }, terms, orderFor)).toEqual([]);
    expect(buildDocuments({ ...product, deleted: true }, terms, orderFor)).toEqual([]);
    const [document] = buildDocuments(
      { ...product, categoryId: 'missing', brandId: 'missing', packUnitCode: 'box' },
      terms,
      orderFor,
    );
    expect(document).toMatchObject({ categoryNames: '', brandName: null, packText: '20 box' });
  });
});
