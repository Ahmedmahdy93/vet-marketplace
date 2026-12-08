import { describe, expect, it } from 'vitest';
import {
  diffTerms,
  disallowedFields,
  missingLanguages,
  type Term,
  termEventPayload,
  termKindOf,
  translationKey,
} from './term.js';

const base: Term = {
  kind: 'category',
  id: '019b0000-0000-7000-8000-000000000001',
  code: null,
  parentId: null,
  level: 1,
  position: 0,
  version: 1,
  createdAt: new Date('2026-12-08T10:00:00Z'),
  updatedAt: new Date('2026-12-08T10:00:00Z'),
  updatedBy: null,
  deletedAt: null,
  translations: [
    { languageCode: 'ar', name: 'مكملات', description: null, slug: 'مكملات' },
    { languageCode: 'en', name: 'Supplements', description: 'Vitamins too', slug: 'supplements' },
  ],
};

describe('termKindOf', () => {
  it('maps the route segment to the kind', () => {
    expect(termKindOf('active-ingredients')).toBe('active_ingredient');
    expect(termKindOf('species')).toBe('species');
    expect(termKindOf('products')).toBeUndefined();
  });
});

describe('translationKey', () => {
  it('is the code for species and pack units, the id otherwise', () => {
    expect(translationKey(base)).toBe(base.id);
    expect(translationKey({ ...base, kind: 'species', code: 'dog' })).toBe('dog');
    expect(() => translationKey({ ...base, kind: 'pack_unit' })).toThrow(/no code/);
  });
});

describe('disallowedFields', () => {
  it('lists what the kind does not have', () => {
    expect(
      disallowedFields('brand', {
        code: 'x',
        parentId: null,
        position: 1,
        translations: { en: { name: 'B', description: 'd', slug: 'b' } },
      }),
    ).toEqual(['code', 'parentId', 'position', 'translations.en.description']);
    expect(
      disallowedFields('category', { translations: { en: { name: 'C', description: null } } }),
    ).toEqual([]);
    expect(
      disallowedFields('species', {
        code: 'dog',
        translations: { en: { slug: 'dog', name: 'Dog' } },
      }),
    ).toEqual(['translations.en.slug']);
  });
});

describe('missingLanguages', () => {
  it('names the required languages without a row', () => {
    expect(missingLanguages(base, ['ar', 'en'])).toEqual([]);
    expect(
      missingLanguages(
        {
          ...base,
          translations: base.translations.filter(
            (translation) => translation.languageCode === 'ar',
          ),
        },
        ['ar', 'en'],
      ),
    ).toEqual(['en']);
  });
});

describe('diffTerms', () => {
  it('records changed fields with their values before and after', () => {
    const after: Term = {
      ...base,
      position: 3,
      translations: [
        ...base.translations.filter((translation) => translation.languageCode === 'ar'),
        {
          languageCode: 'en',
          name: 'Supplements and vitamins',
          description: 'Vitamins too',
          slug: 'supplements',
        },
        { languageCode: 'fr', name: 'Compléments', description: 'Aussi', slug: 'compléments' },
      ],
    };
    expect(diffTerms(base, after)).toEqual({
      changedFields: [
        'position',
        'translations.en.name',
        'translations.fr.name',
        'translations.fr.description',
        'translations.fr.slug',
      ],
      before: {
        position: 0,
        'translations.en.name': 'Supplements',
        'translations.fr.name': null,
        'translations.fr.description': null,
        'translations.fr.slug': null,
      },
      after: {
        position: 3,
        'translations.en.name': 'Supplements and vitamins',
        'translations.fr.name': 'Compléments',
        'translations.fr.description': 'Aussi',
        'translations.fr.slug': 'compléments',
      },
    });
    expect(diffTerms(base, base).changedFields).toEqual([]);
  });
});

describe('termEventPayload', () => {
  it('carries the text in every language, never the description', () => {
    expect(termEventPayload(base, false)).toEqual({
      kind: 'category',
      termId: base.id,
      code: null,
      parentId: null,
      level: 1,
      position: 0,
      deleted: false,
      translations: {
        ar: { name: 'مكملات', slug: 'مكملات' },
        en: { name: 'Supplements', slug: 'supplements' },
      },
    });
  });
});
