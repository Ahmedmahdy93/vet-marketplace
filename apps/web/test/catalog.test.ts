import { describe, expect, it } from 'vitest';
import {
  categoryTree,
  createTermBody,
  describeGap,
  ingredientsFrom,
  languageOrder,
  languagesFrom,
  movedImageIds,
  nameOf,
  pickText,
  productBody,
  productFilterFrom,
  productsHref,
  productValuesFrom,
  termFilterFrom,
  termsHref,
  termValuesFrom,
  translationsBody,
  translationsOf,
  updateTermBody,
  type CatalogTerm,
} from '../src/lib/catalog/forms';

const LANGUAGES = [
  {
    code: 'ar',
    nativeName: 'العربية',
    direction: 'rtl' as const,
    isDefault: true,
    requiredForPublish: true,
  },
  {
    code: 'en',
    nativeName: 'English',
    direction: 'ltr' as const,
    isDefault: false,
    requiredForPublish: true,
  },
];

const UUID_A = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8e';
const UUID_B = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8f';
const UUID_C = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d90';

function term(id: string, parentId: string | null, position: number | null): CatalogTerm {
  return {
    kind: 'categories',
    id,
    code: null,
    parentId,
    level: parentId === null ? 1 : 2,
    position,
    version: 1,
    translations: { en: { name: id.slice(-2), description: null, slug: id.slice(-2) } },
    missingLanguages: ['ar'],
    deletedAt: null,
    createdAt: '2026-12-08T10:00:00.000Z',
    updatedAt: '2026-12-08T10:00:00.000Z',
    updatedBy: null,
  };
}

describe('languages', () => {
  it('orders the page language first, then the default, then the rest', () => {
    expect(languageOrder('en', LANGUAGES)).toEqual(['en', 'ar']);
    expect(languageOrder('ar', LANGUAGES)).toEqual(['ar', 'en']);
    expect(languageOrder('fr', LANGUAGES)).toEqual(['ar', 'en']);
  });

  it('picks the first text in that order and says which language it is', () => {
    const translations = { en: { name: 'Vitamins' }, ar: { name: 'فيتامينات' } };
    expect(pickText(translations, ['ar', 'en'])).toEqual({
      language: 'ar',
      text: { name: 'فيتامينات' },
    });
    expect(pickText({ en: { name: 'Vitamins' } }, ['ar', 'en'])?.language).toBe('en');
    expect(pickText({ fr: { name: 'Vitamines' } }, ['ar', 'en'])?.language).toBe('fr');
    expect(pickText({}, ['ar', 'en'])).toBeUndefined();
    expect(nameOf({}, ['ar'], 'Untitled')).toBe('Untitled');
  });
});

describe('translation columns', () => {
  it('reads the languages and the texts from the form fields', () => {
    const formData = new FormData();
    formData.set('translations.ar.name', ' فيتامينات ');
    formData.set('translations.ar.description', '');
    formData.set('translations.ar.slug', '');
    formData.set('translations.en.name', 'Vitamins');
    formData.set('translations.en.description', 'For every species.');
    formData.set('translations.en.slug', 'vitamins');
    formData.set('translations.xx.slug', 'ignored: no name field');
    expect(languagesFrom(formData)).toEqual(['ar', 'en']);
    expect(termValuesFrom(formData, ['ar', 'en']).translations).toEqual({
      ar: { name: 'فيتامينات', description: '', slug: '' },
      en: { name: 'Vitamins', description: 'For every species.', slug: 'vitamins' },
    });
  });

  it('writes a language only when its column has text, and clears a description on purpose', () => {
    const values = {
      ar: { name: 'فيتامينات', description: '', slug: '' },
      en: { name: '', description: '', slug: '' },
      fr: { name: '', description: 'Texte', slug: '' },
    };
    expect(translationsBody(values, { description: true, slug: true })).toEqual({
      ar: { name: 'فيتامينات', description: null },
      fr: { name: '', description: 'Texte' },
    });
    expect(
      translationsBody(
        { en: { name: 'Bayer', description: 'dropped', slug: 'bayer' } },
        {
          description: false,
          slug: true,
        },
      ),
    ).toEqual({ en: { name: 'Bayer', slug: 'bayer' } });
    expect(
      translationsBody(
        { en: { name: 'Dogs', description: 'dropped', slug: 'dropped' } },
        {
          description: false,
          slug: false,
        },
      ),
    ).toEqual({ en: { name: 'Dogs' } });
  });

  it('shows an entity the way the API returned it', () => {
    expect(
      translationsOf({ en: { name: 'Vitamins', description: null, slug: 'vitamins' } }),
    ).toEqual({ en: { name: 'Vitamins', description: '', slug: 'vitamins' } });
  });
});

describe('term bodies', () => {
  it('sends the fields of the kind, the code lowercased and only on creation', () => {
    const values = {
      code: ' DOG ',
      parentId: UUID_A,
      position: '3',
      translations: { en: { name: 'Dogs' } },
    };
    expect(createTermBody('species', values)).toEqual({
      code: 'dog',
      translations: { en: { name: 'Dogs' } },
    });
    expect(createTermBody('categories', values)).toEqual({
      parentId: UUID_A,
      position: 3,
      translations: { en: { name: 'Dogs', description: null } },
    });
    expect(updateTermBody('species', values, 2)).toEqual({
      version: 2,
      translations: { en: { name: 'Dogs' } },
    });
    expect(updateTermBody('categories', { parentId: '', position: '' }, 5)).toEqual({
      version: 5,
      parentId: null,
      translations: {},
    });
    expect(createTermBody('categories', { position: 'three' }).position).toBeNaN();
  });

  it('builds the category tree in position order and keeps orphans visible', () => {
    const tree = categoryTree([
      term(UUID_B, UUID_A, 2),
      term(UUID_C, '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d99', 0),
      term(UUID_A, null, 1),
      term('01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d91', UUID_A, 1),
    ]);
    expect(tree.map((node) => [node.term.id, node.children.map((child) => child.id)])).toEqual([
      [UUID_A, ['01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d91', UUID_B]],
      [UUID_C, []],
    ]);
  });
});

describe('product bodies', () => {
  it('reads the ingredient rows in order, keeping a row with no ingredient for the API to refuse', () => {
    const formData = new FormData();
    formData.set('ingredients.0.ingredientId', UUID_A);
    formData.set('ingredients.0.strength', ' 200 mg ');
    formData.set('ingredients.1.ingredientId', '');
    formData.set('ingredients.1.strength', '');
    formData.set('ingredients.3.ingredientId', UUID_B);
    expect(ingredientsFrom(formData)).toEqual([
      { ingredientId: UUID_A, strength: '200 mg' },
      { ingredientId: '', strength: '' },
    ]);
  });

  it('sends every field, clearing empty optional ones and replacing the lists', () => {
    const formData = new FormData();
    formData.set('categoryId', UUID_A);
    formData.set('brandId', '');
    formData.set('manufacturerId', UUID_B);
    formData.set('barcode', ' 6221000000013 ');
    formData.set('packQuantity', '100');
    formData.set('packUnitCode', 'ml');
    formData.set('dispensingClass', 'prescription');
    formData.set('storageClass', 'hot');
    formData.set('taxCategory', '');
    formData.append('speciesCodes', 'dog');
    formData.append('speciesCodes', 'cat');
    formData.append('speciesCodes', 'dog');
    formData.set('ingredients.0.ingredientId', UUID_C);
    formData.set('ingredients.0.strength', '');
    formData.set('translations.en.name', 'Vitamin E');
    formData.set('translations.en.description', '');
    formData.set('translations.en.slug', '');
    formData.set('translations.ar.name', '');
    formData.set('translations.ar.description', '');
    formData.set('translations.ar.slug', '');
    const values = productValuesFrom(formData, ['ar', 'en']);
    expect(productBody(values)).toEqual({
      categoryId: UUID_A,
      brandId: null,
      manufacturerId: UUID_B,
      barcode: '6221000000013',
      packQuantity: 100,
      packUnitCode: 'ml',
      dispensingClass: 'prescription',
      storageClass: 'ambient',
      speciesCodes: ['dog', 'cat'],
      ingredients: [{ ingredientId: UUID_C, strength: null }],
      translations: { en: { name: 'Vitamin E', description: null } },
    });
    expect(productBody({ packQuantity: '', taxCategory: 'exempt' })).toMatchObject({
      categoryId: '',
      packQuantity: null,
      taxCategory: 'exempt',
      speciesCodes: [],
      ingredients: [],
      translations: {},
    });
  });

  it('puts the publish gaps into words and moves an image a step', () => {
    expect(describeGap('/translations/en/description')).toEqual({
      kind: 'translation',
      language: 'en',
      field: 'description',
    });
    expect(describeGap('/packQuantity')).toEqual({ kind: 'field', field: 'packQuantity' });
    expect(describeGap('/images')).toEqual({ kind: 'other', pointer: '/images' });
    const images = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(movedImageIds(images, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(movedImageIds(images, 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(movedImageIds(images, 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(movedImageIds(images, 'zz', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('list filters', () => {
  it('keeps only values the API accepts and writes them back into a link', () => {
    const filter = productFilterFrom({
      status: 'published',
      categoryId: UUID_A.toUpperCase(),
      brandId: 'not-an-id',
      missingLanguage: 'en',
      q: ['  vitamin ', 'second'],
      cursor: UUID_B,
    });
    expect(filter).toEqual({
      status: 'published',
      categoryId: UUID_A,
      missingLanguage: 'en',
      q: 'vitamin',
      cursor: UUID_B,
    });
    expect(productsHref(filter, UUID_C)).toBe(
      `/admin/catalog/products?status=published&categoryId=${UUID_A}&missingLanguage=en&q=vitamin&cursor=${UUID_C}`,
    );
    expect(productFilterFrom({ status: 'live', missingLanguage: 'eng' })).toEqual({});
    expect(productsHref({})).toBe('/admin/catalog/products');
  });

  it('offers deleted terms only for the kinds that keep them', () => {
    expect(termFilterFrom('brands', { q: 'bay', includeDeleted: 'true' })).toEqual({
      q: 'bay',
      includeDeleted: 'true',
    });
    expect(termFilterFrom('species', { includeDeleted: 'true', missingLanguage: 'ar' })).toEqual({
      missingLanguage: 'ar',
    });
    expect(termsHref('pack-units', { q: 'box' })).toBe('/admin/catalog/terms/pack-units?q=box');
  });
});
