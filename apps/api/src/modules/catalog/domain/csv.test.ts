import { describe, expect, it } from 'vitest';
import { checkHeader, normalizeColumn, rowPointer, translatedColumn } from './csv.js';
import {
  checkProductHeader,
  parseProductRow,
  productColumnOfError,
  productColumnOfPointer,
  productHeader,
  productRecord,
} from './product-csv.js';
import type { Product } from './product.js';
import { checkTermHeader, parseTermRow, termHeader, termRecord } from './term-csv.js';
import { AMBIGUOUS, TermIndex } from './term-index.js';
import type { Term } from './term.js';

const now = new Date('2026-12-08T10:00:00Z');

function term(
  kind: Term['kind'],
  id: string,
  translations: Record<string, { name: string; slug?: string }>,
  code: string | null = null,
): Term {
  return {
    kind,
    id,
    code,
    parentId: null,
    level: null,
    position: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedBy: null,
    deletedAt: null,
    translations: Object.entries(translations).map(([languageCode, text]) => ({
      languageCode,
      name: text.name,
      description: null,
      slug: text.slug ?? null,
    })),
  };
}

const bayer = term('brand', '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8e', {
  ar: { name: 'باير', slug: 'باير' },
  en: { name: 'Bayer', slug: 'bayer' },
});
const dog = term(
  'species',
  '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8f',
  { en: { name: 'Dogs' } },
  'dog',
);

describe('CSV headers', () => {
  it('normalises header cells and reads language suffixes', () => {
    expect(normalizeColumn(' Name EN ')).toBe('name_en');
    expect(normalizeColumn('pack-quantity')).toBe('pack_quantity');
    expect(translatedColumn('description_ar')).toEqual({ field: 'description', language: 'ar' });
    expect(translatedColumn('slug_pt-br')).toEqual({ field: 'slug', language: 'pt-br' });
    expect(translatedColumn('barcode')).toBeUndefined();
    expect(translatedColumn('name_')).toBeUndefined();
  });

  it('finds unknown, repeated and foreign-language columns', () => {
    expect(checkHeader(['id', 'name_en', 'name_ar'], ['id'], ['name'], ['ar', 'en'])).toEqual({
      unknown: undefined,
      duplicate: undefined,
      unknownLanguage: undefined,
      languages: ['en', 'ar'],
    });
    expect(checkHeader(['id', 'price', 'id'], ['id'], ['name'], ['ar'])).toMatchObject({
      unknown: 'price',
      duplicate: 'id',
    });
    expect(checkHeader(['slug_en'], [], ['name'], ['en'])).toMatchObject({ unknown: 'slug_en' });
    expect(checkHeader(['name_fr'], [], ['name'], ['ar', 'en'])).toMatchObject({
      unknownLanguage: 'fr',
    });
    expect(checkProductHeader(['code'], ['ar'])).toMatchObject({ unknown: 'code' });
    expect(checkTermHeader('species', ['code', 'name_ar'], ['ar'])).toMatchObject({
      unknown: undefined,
    });
    expect(checkTermHeader('brand', ['code'], ['ar'])).toMatchObject({ unknown: 'code' });
    expect(checkTermHeader('brand', ['description_en'], ['en'])).toMatchObject({
      unknown: 'description_en',
    });
  });

  it('lists the columns of each file', () => {
    expect(productHeader(['ar'])).toEqual([
      'id',
      'status',
      'barcode',
      'category',
      'brand',
      'manufacturer',
      'pack_quantity',
      'pack_unit',
      'dispensing_class',
      'storage_class',
      'tax_category',
      'species',
      'ingredients',
      'images',
      'name_ar',
      'description_ar',
      'slug_ar',
    ]);
    expect(termHeader('category', ['ar'])).toEqual([
      'id',
      'parent',
      'position',
      'name_ar',
      'description_ar',
      'slug_ar',
    ]);
    expect(termHeader('species', ['ar', 'en'])).toEqual(['id', 'code', 'name_ar', 'name_en']);
    expect(termHeader('manufacturer', ['en'])).toEqual(['id', 'name_en']);
  });
});

describe('product rows', () => {
  it('reads every cell, Western digits included, and leaves empty ones out', () => {
    const row = parseProductRow(
      2,
      {
        id: '',
        status: 'Published',
        barcode: '٦٢٢١٠٠٠٠٠٠٠١٣',
        category: ' Vitamins ',
        pack_quantity: '١٠٠',
        pack_unit: 'ML',
        dispensing_class: '',
        species: 'dog; cat,poultry',
        ingredients: 'Vitamin E: 200 mg; Ivermectin',
        name_en: 'Vitamin E',
        description_en: '',
        slug_en: 'vitamin-e',
        name_ar: '',
      },
      ['en', 'ar'],
    );
    expect(row).toEqual({
      number: 2,
      blank: false,
      errors: [],
      id: undefined,
      status: 'published',
      barcode: '6221000000013',
      category: 'Vitamins',
      brand: undefined,
      manufacturer: undefined,
      packQuantity: 100,
      packUnit: 'ml',
      dispensingClass: undefined,
      storageClass: undefined,
      taxCategory: undefined,
      species: ['dog', 'cat', 'poultry'],
      ingredients: [
        { reference: 'Vitamin E', strength: '200 mg' },
        { reference: 'Ivermectin', strength: null },
      ],
      translations: { en: { name: 'Vitamin E', slug: 'vitamin-e' } },
    });
    expect(parseProductRow(3, { id: '', name_en: '  ' }, ['en'])).toMatchObject({ blank: true });
  });

  it('reports each cell it cannot read, by column', () => {
    const row = parseProductRow(
      4,
      {
        id: 'not-a-uuid',
        status: 'live',
        barcode: '12',
        pack_quantity: '0',
        dispensing_class: 'free',
        storage_class: 'hot',
        tax_category: 'VAT 14',
        slug_en: 'Not A Slug',
        name_en: 'x'.repeat(201),
      },
      ['en'],
    );
    expect(row.blank).toBe(false);
    expect(row.errors).toEqual([
      { column: 'name_en', code: 'validation.too_big', params: { maximum: 200 } },
      { column: 'slug_en', code: 'validation.invalid_format', params: { format: 'slug' } },
      { column: 'barcode', code: 'validation.invalid_format', params: { format: 'barcode' } },
      { column: 'tax_category', code: 'validation.invalid_value' },
      { column: 'id', code: 'validation.invalid_format', params: { format: 'uuid' } },
      { column: 'status', code: 'validation.invalid_value' },
      { column: 'pack_quantity', code: 'validation.too_small', params: { minimum: 1 } },
      { column: 'dispensing_class', code: 'validation.invalid_value' },
      { column: 'storage_class', code: 'validation.invalid_value' },
    ]);
    expect(parseProductRow(5, { pack_quantity: 'ten' }, []).errors).toEqual([
      { column: 'pack_quantity', code: 'validation.invalid_format', params: { format: 'integer' } },
    ]);
  });

  it('writes a product the way the import reads it', () => {
    const product: Product = {
      id: '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d80',
      categoryId: 'cat-1',
      brandId: bayer.id,
      manufacturerId: null,
      barcode: null,
      packQuantity: 100,
      packUnitCode: 'ml',
      dispensingClass: 'otc',
      storageClass: 'chilled',
      taxCategory: 'standard',
      status: 'draft',
      publishedAt: null,
      version: 3,
      createdAt: now,
      updatedAt: now,
      updatedBy: null,
      deletedAt: null,
      mergedIntoId: null,
      translations: [
        { languageCode: 'en', name: 'Vitamin E', description: 'Good', slug: 'vitamin-e' },
      ],
      speciesCodes: ['cat', 'dog'],
      ingredients: [
        { ingredientId: 'ing-1', strength: '200 mg' },
        { ingredientId: 'ing-2', strength: null },
      ],
      images: [],
    };
    expect(
      productRecord(product, ['ar', 'en'], {
        category: (id) => `category:${id}`,
        brand: () => 'bayer',
        manufacturer: () => 'never',
        packUnit: (code) => code,
        species: (code) => code,
        ingredient: (id) => (id === 'ing-1' ? 'Vitamin E' : 'Ivermectin'),
        image: (key) => `https://files.test/${key}`,
      }),
    ).toEqual([
      product.id,
      'draft',
      '',
      'category:cat-1',
      'bayer',
      '',
      '100',
      'ml',
      'otc',
      'chilled',
      'standard',
      'cat; dog',
      'Vitamin E: 200 mg; Ivermectin',
      '',
      '',
      '',
      '',
      'Vitamin E',
      'Good',
      'vitamin-e',
    ]);
  });

  it('maps the pointers and codes a save answers back to columns', () => {
    expect(productColumnOfPointer('/translations/en/description')).toBe('description_en');
    expect(productColumnOfPointer('/speciesCodes/1')).toBe('species');
    expect(productColumnOfPointer('/ingredients/0/ingredientId')).toBe('ingredients');
    expect(productColumnOfPointer('/packUnitCode')).toBe('pack_unit');
    expect(productColumnOfPointer('/imageIds')).toBeUndefined();
    expect(productColumnOfError('catalog.barcode_taken', { barcode: '1' })).toBe('barcode');
    expect(productColumnOfError('catalog.slug_taken', { language: 'ar', slug: 'x' })).toBe(
      'slug_ar',
    );
    expect(productColumnOfError('catalog.already_published', {})).toBe('status');
    expect(productColumnOfError('common.version_conflict', {})).toBeUndefined();
    expect(rowPointer(7, 'name_en')).toBe('/rows/7/name_en');
    expect(rowPointer(7, undefined)).toBe('/rows/7');
  });
});

describe('term rows', () => {
  it('reads only the columns the kind has and writes a term back', () => {
    expect(
      parseTermRow(
        'category',
        2,
        { id: '', parent: 'Supplements', position: '٣', name_ar: 'فيتامينات', slug_ar: '' },
        ['ar'],
      ),
    ).toEqual({
      number: 2,
      blank: false,
      errors: [],
      id: undefined,
      code: undefined,
      parent: 'Supplements',
      position: 3,
      translations: { ar: { name: 'فيتامينات' } },
    });
    expect(parseTermRow('species', 2, { code: 'Dog', name_en: 'Dogs' }, ['en'])).toMatchObject({
      code: 'dog',
      parent: undefined,
    });
    expect(parseTermRow('species', 2, { code: 'Dog Food', name_en: 'x' }, ['en']).errors).toEqual([
      { column: 'code', code: 'validation.invalid_format', params: { format: 'code' } },
    ]);
    expect(termRecord('brand', bayer, ['en', 'fr'], () => 'parent')).toEqual([
      bayer.id,
      'Bayer',
      'bayer',
      '',
      '',
    ]);
    expect(termRecord('species', dog, ['en'], () => 'parent')).toEqual([dog.id, 'dog', 'Dogs']);
  });
});

describe('TermIndex', () => {
  const index = TermIndex.of([
    bayer,
    dog,
    term('brand', '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d90', { en: { name: 'Acme', slug: 'acme' } }),
    term('brand', '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d91', { ar: { name: 'Acme', slug: 'acme' } }),
  ]);

  it('finds a term by id, code, slug or name in any language', () => {
    expect(index.resolve(bayer.id)).toBe(bayer);
    expect(index.resolve(bayer.id.toUpperCase())).toBe(bayer);
    expect(index.resolve('DOG')).toBe(dog);
    expect(index.resolve('bayer')).toBe(bayer);
    expect(index.resolve('باير')).toBe(bayer);
    expect(index.resolve(' BAYER ')).toBe(bayer);
    expect(index.resolve('dogs')).toBe(dog);
    expect(index.resolve('zoetis')).toBeUndefined();
    expect(index.resolve('')).toBeUndefined();
  });

  it('says when several terms share a slug or name, and matches a name per language', () => {
    expect(index.resolve('acme')).toBe(AMBIGUOUS);
    expect(index.resolve('Acme')).toBe(AMBIGUOUS);
    expect(index.named('en', 'acme').map((found) => found.id)).toEqual([
      '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d90',
    ]);
    expect(index.named('ar', 'Bayer')).toEqual([]);
    expect(index.bySlugInAnyLanguage('acme')).toBe(AMBIGUOUS);
    expect(index.bySlugInAnyLanguage('bayer')).toBe(bayer);
  });

  it('labels a term by code, else slug, else name, in the first language that has one', () => {
    expect(TermIndex.label(dog, ['ar', 'en'])).toBe('dog');
    expect(TermIndex.label(bayer, ['ar', 'en'])).toBe('باير');
    expect(TermIndex.label(bayer, ['en', 'ar'])).toBe('bayer');
    const nameOnly = term('manufacturer', '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d92', {
      en: { name: 'Bayer AG' },
    });
    expect(TermIndex.label(nameOnly, ['ar', 'en'])).toBe('Bayer AG');
    expect(TermIndex.label(nameOnly, ['fr'])).toBe(nameOnly.id);
  });

  it('replaces a term on add and drops a deleted one', () => {
    const fresh = TermIndex.of([bayer]);
    fresh.add({
      ...bayer,
      translations: [
        { languageCode: 'en', name: 'Bayer Animal Health', description: null, slug: 'bayer' },
      ],
    });
    expect(fresh.named('en', 'Bayer')).toEqual([]);
    expect(fresh.resolve('bayer')).toMatchObject({ id: bayer.id });
    expect(fresh.resolve('Bayer Animal Health')).toMatchObject({ id: bayer.id });
    fresh.add({ ...bayer, deletedAt: now });
    expect(fresh.resolve('bayer')).toBeUndefined();
    expect(fresh.get(bayer.id)).toBeUndefined();
  });
});
