import { MoneyAmount } from '@vet/contracts';
import { z } from 'zod';
import { MAX_LEXICON_WORDS } from '../application/lexicon.js';
import { SEARCH_SORTS } from '../application/ports.js';
import { MAX_QUERY_LENGTH } from '../domain/query.js';

/** The most products one page may hold. */
export const MAX_PAGE_SIZE = 48;
/** The deepest page: beyond it a buyer narrows the search instead. */
export const MAX_PAGE = 100;

const LanguageCode = z
  .string()
  .regex(/^[a-z]{2}$/)
  .meta({ description: 'A language code from GET /v1/languages.' });
const regionCode = z
  .string()
  .regex(/^EG-[A-Z]{1,3}$/)
  .meta({ description: 'A governorate code from GET /v1/regions.' });
const TermCode = z.string().regex(/^[a-z0-9_]+$/);

export const SearchQuery = z.strictObject({
  q: z.string().trim().max(MAX_QUERY_LENGTH).optional().meta({
    description:
      'Words in Arabic or English, in any spelling of the Arabic letters, or a whole barcode. Without it the filters alone decide.',
  }),
  categoryId: z.uuid().optional().meta({
    description: 'A category; a top-level one includes its sub-categories.',
  }),
  brandId: z.uuid().optional(),
  manufacturerId: z.uuid().optional(),
  speciesCode: TermCode.optional(),
  regionCode: regionCode.optional().meta({
    description:
      "The buyer's governorate: offers count only when a seller delivers there. Without it, every live offer counts.",
  }),
  availability: z.enum(['all', 'available']).default('all').meta({
    description: 'available: only products with at least one offer that passes.',
  }),
  minPrice: MoneyAmount.optional().meta({ description: 'The lowest "from" price, inclusive.' }),
  maxPrice: MoneyAmount.optional().meta({ description: 'The highest "from" price, inclusive.' }),
  sort: z.enum(SEARCH_SORTS).optional().meta({
    description: 'Default: relevance with words, newest without.',
  }),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(24),
});

const TermLink = z.object({ id: z.uuid(), name: z.string(), slug: z.string() });

export const SearchResultItemResponse = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string().meta({ description: 'The address in `language`.' }),
  language: LanguageCode.meta({
    description: 'The language of the text: the one asked for unless it fell back.',
  }),
  image: z.string().nullable().meta({ description: 'The main image, if any.' }),
  category: TermLink,
  brand: TermLink.nullable(),
  pack: z.object({ quantity: z.int(), unitCode: z.string(), unitName: z.string() }).nullable(),
  speciesCodes: z.array(z.string()),
  offers: z.object({
    count: z.int().meta({ description: 'The offers that pass, in the governorate if given.' }),
    fromPrice: MoneyAmount.nullable().meta({ description: 'The lowest unit price among them.' }),
    inStock: z.boolean().meta({ description: 'Whether any of them has stock.' }),
  }),
});

const FacetTerm = TermLink.extend({ count: z.int() });
const FacetCode = z.object({ code: z.string(), name: z.string(), count: z.int() });

export const SearchFacetsResponse = z
  .object({
    categories: z.array(FacetTerm),
    brands: z.array(FacetTerm),
    species: z.array(FacetCode),
  })
  .meta({
    id: 'SearchFacets',
    description:
      'How the matching products spread over categories, brands and species, for the filters.',
  });

export const SearchResponse = z
  .object({
    query: z.string().nullable(),
    language: LanguageCode,
    sort: z.enum(SEARCH_SORTS),
    total: z.int(),
    page: z.int(),
    limit: z.int(),
    pageCount: z.int(),
    products: z.array(SearchResultItemResponse),
    facets: SearchFacetsResponse,
  })
  .meta({ id: 'SearchResult' });

// Staff: stop words and synonyms

export const LanguageParam = LanguageCode;
export const GroupIdParam = z.uuid();

const word = z.string().trim().min(1).max(60);

export const LexiconWordResponse = z.object({
  word: z.string(),
  stem: z.string().meta({ description: 'What the word becomes in the index.' }),
});

export const StopWordsResponse = z
  .object({ language: LanguageCode, words: z.array(LexiconWordResponse) })
  .meta({ id: 'StopWords' });

export const ReplaceStopWordsRequest = z.strictObject({
  words: z.array(word).max(MAX_LEXICON_WORDS).meta({
    description: 'The whole list; words that normalise to the same stem count once.',
  }),
});

export const SynonymGroupResponse = z
  .object({
    id: z.uuid(),
    language: LanguageCode,
    words: z.array(LexiconWordResponse),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'SynonymGroup' });

export const SynonymGroupListResponse = z.object({ groups: z.array(SynonymGroupResponse) });

export const SynonymGroupListQuery = z.strictObject({ language: LanguageCode });

export const CreateSynonymGroupRequest = z.strictObject({
  language: LanguageCode,
  words: z.array(word).min(2).max(MAX_LEXICON_WORDS).meta({
    description:
      'Words a buyer may use for one another; a query with any of them matches products named with the others. A word belongs to one group per language.',
  }),
});

export const RebuildQueuedResponse = z.object({ queued: z.literal(true) });
