import { z } from 'zod';
import { MAX_SLUG_LENGTH, SLUG_PATTERN } from '../domain/slug.js';
import { TERM_CODE_PATTERN, TERM_PATHS } from '../domain/term.js';

export const TermKindParam = z.enum(TERM_PATHS).meta({
  description:
    'The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code.',
});

export const TermIdParam = z.uuid();

const LanguageCode = z
  .string()
  .regex(/^[a-z]{2}$/)
  .meta({ description: 'A language code from GET /v1/languages.' });

const TermName = z.string().trim().min(1).max(160);

const TermSlug = z.string().max(MAX_SLUG_LENGTH).regex(SLUG_PATTERN).meta({
  description:
    'The address in this language: lowercase words joined by hyphens, Arabic words for Arabic. Made from the name when left out of a new translation; kept when left out of an existing one.',
});

export const TermTranslationRequest = z
  .strictObject({
    name: TermName,
    description: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .nullable()
      .optional()
      .meta({ description: 'Categories only. Null clears it.' }),
    slug: TermSlug.optional(),
  })
  .meta({ id: 'CatalogTermTranslationInput' });

const Translations = z
  .record(LanguageCode, TermTranslationRequest)
  .meta({ description: 'Keyed by language code.' });

const Position = z
  .int()
  .min(0)
  .max(1_000_000)
  .meta({ description: 'Categories: the order among siblings, lowest first.' });

export const CreateTermRequest = z
  .strictObject({
    code: z.string().regex(TERM_CODE_PATTERN).optional().meta({
      description: 'Species and pack units: a short stable code, such as dog or box.',
    }),
    parentId: z
      .uuid()
      .nullable()
      .optional()
      .meta({ description: 'Categories: a top-level category, or null for the top level.' }),
    position: Position.optional(),
    translations: Translations,
  })
  .meta({ description: 'A new term with its text in one or more languages.' });

export const UpdateTermRequest = z
  .strictObject({
    version: z
      .int()
      .min(1)
      .meta({ description: 'The version you read; 409 when it changed since.' }),
    parentId: z.uuid().nullable().optional(),
    position: Position.optional(),
    translations: Translations.optional().meta({
      description: 'The languages to write; the rest keep their rows.',
    }),
  })
  .meta({ description: 'What to change; a missing field keeps its value.' });

export const TermTranslationResponse = z
  .object({
    name: z.string(),
    description: z.string().nullable(),
    slug: z.string().nullable().meta({ description: 'The current address in this language.' }),
  })
  .meta({ id: 'CatalogTermTranslation' });

export const TermResponse = z
  .object({
    kind: z.enum(TERM_PATHS),
    id: z.uuid(),
    code: z.string().nullable(),
    parentId: z.uuid().nullable(),
    level: z.int().nullable(),
    position: z.int().nullable(),
    version: z.int().min(1),
    translations: z.record(LanguageCode, TermTranslationResponse),
    missingLanguages: z.array(z.string()).meta({
      description: 'The languages required for publishing that the term has no text in.',
    }),
    deletedAt: z.iso.datetime({ offset: true }).nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
    updatedBy: z.uuid().nullable().meta({ description: 'The staff user who last changed it.' }),
  })
  .meta({ id: 'CatalogTerm' });

export const TermListResponse = z.object({ terms: z.array(TermResponse) });

export const TermListQuery = z.strictObject({
  includeDeleted: z.stringbool().optional().meta({
    description: 'Categories and brands: also the deleted ones.',
  }),
  parentId: z.uuid().optional().meta({ description: "Categories: one parent's children." }),
  topLevel: z.stringbool().optional().meta({ description: 'Categories: the top level only.' }),
  missingLanguage: LanguageCode.optional().meta({
    description: 'Only terms with no text in this language.',
  }),
  q: z.string().trim().min(1).max(80).optional().meta({
    description: 'A piece of a name in any language, or of the code.',
  }),
});

export const LaunchTermsResponse = z
  .object({
    created: z.int(),
    existing: z.int().meta({ description: 'Already there, left as they are.' }),
  })
  .meta({ id: 'LaunchTermsResult' });

const resolvedFields = {
  id: z.uuid(),
  name: z.string(),
  language: LanguageCode.meta({
    description: 'The language of the text: the one asked for unless it fell back.',
  }),
};

export const CategoryChildResponse = z
  .object({
    ...resolvedFields,
    description: z.string().nullable(),
    slug: z.string().meta({ description: 'The address in `language`.' }),
    position: z.int(),
  })
  .meta({ id: 'CategoryChild' });

export const CategoryResponse = CategoryChildResponse.extend({
  children: z.array(CategoryChildResponse).meta({ description: 'By position.' }),
}).meta({ id: 'Category' });

export const CategoryTreeResponse = z.object({
  categories: z.array(CategoryResponse).meta({ description: 'Top-level categories by position.' }),
});

export const BrandResponse = z
  .object({ ...resolvedFields, slug: z.string() })
  .meta({ id: 'Brand' });

export const BrandListResponse = z.object({
  brands: z.array(BrandResponse).meta({ description: 'Sorted by name in the response language.' }),
});

export const SpeciesResponse = z
  .object({ ...resolvedFields, code: z.string().meta({ description: 'Such as dog or poultry.' }) })
  .meta({ id: 'Species' });

export const SpeciesListResponse = z.object({ species: z.array(SpeciesResponse) });
