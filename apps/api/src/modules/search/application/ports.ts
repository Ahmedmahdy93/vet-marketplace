import type { Money } from '@vet/money';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type { OfferCopy, ProductCopy, TermCopy, TermKind } from '../domain/copies.js';
import type { DocumentFields } from '../domain/document.js';

/**
 * How a copy is applied: `newer` is the sequence rule for events (only a higher sequence number
 * writes); `same_or_newer` lets the rebuild refresh a copy from a direct read of the same version.
 */
export type ApplyMode = 'newer' | 'same_or_newer';

export interface TermCopiesRepository {
  /** True when the row was written. */
  apply(copy: TermCopy, mode: ApplyMode): Promise<boolean>;
  find(ids: readonly string[]): Promise<readonly TermCopy[]>;
  findByCodes(kind: TermKind, codes: readonly string[]): Promise<readonly TermCopy[]>;
  /** The live sub-categories of a category (the spec's two levels). */
  childCategoryIds(categoryId: string): Promise<readonly string[]>;
  /** Every copy: terms are few, and a document names several. */
  all(): Promise<readonly TermCopy[]>;
}
export const TERM_COPIES_REPOSITORY = Symbol('TermCopiesRepository');

export interface ProductCopiesRepository {
  apply(copy: ProductCopy, mode: ApplyMode): Promise<boolean>;
  find(ids: readonly string[]): Promise<readonly ProductCopy[]>;
  /** The products that name the term: in its category (or a sub-category of it), of its brand or manufacturer, for its species, with its ingredient, in its pack unit. */
  idsNamingTerm(term: TermCopy): Promise<readonly string[]>;
  allIds(): Promise<readonly string[]>;
}
export const PRODUCT_COPIES_REPOSITORY = Symbol('ProductCopiesRepository');

export interface OfferCopiesRepository {
  apply(copy: OfferCopy, mode: ApplyMode): Promise<boolean>;
}
export const OFFER_COPIES_REPOSITORY = Symbol('OfferCopiesRepository');

export interface DocumentsRepository {
  /** Replaces the product's documents with these (none deletes them). */
  replace(productId: string, documents: readonly DocumentFields[]): Promise<void>;
}
export const DOCUMENTS_REPOSITORY = Symbol('DocumentsRepository');

export const SEARCH_SORTS = ['relevance', 'price_asc', 'price_desc', 'newest'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/** What the query text became: the tsquery for the vectors, the normalised text for trigrams, the barcode if it is one. */
export interface SearchText {
  readonly tsquery: string | null;
  /** The stems kept for the trigram comparison: every one must come close to a word of the document. */
  readonly words: readonly string[];
  /** Whether the words are also matched by trigram similarity (a typo): at least one is long enough. */
  readonly fuzzy: boolean;
  readonly barcode: string | null;
}

export interface SearchParams {
  readonly text: SearchText | null;
  /** The category and its sub-categories; null for every category. */
  readonly categoryIds: readonly string[] | null;
  readonly brandId: string | null;
  readonly manufacturerId: string | null;
  readonly speciesCode: string | null;
  /** The visitor's governorate: offers count only when they deliver there. */
  readonly regionCode: string | null;
  /** Only products with an offer that passes (in the governorate, when given). */
  readonly availableOnly: boolean;
  readonly minPrice: Money | null;
  readonly maxPrice: Money | null;
  readonly sort: SearchSort;
  readonly limit: number;
  readonly offset: number;
}

export interface SearchHit {
  readonly productId: string;
  readonly score: number;
  /** Offers that pass canSell() (in the governorate, when given). */
  readonly offerCount: number;
  /** The lowest unit price among them. */
  readonly fromPrice: Money | null;
  readonly inStock: boolean;
}

export interface SearchPage {
  readonly hits: readonly SearchHit[];
  readonly total: number;
}

export type FacetName = 'category' | 'brand' | 'species';

export interface FacetCount {
  readonly facet: FacetName;
  /** The category or brand id, or the species code. */
  readonly key: string;
  readonly count: number;
}

export interface DocumentText {
  readonly productId: string;
  readonly languageCode: string;
  readonly name: string;
  readonly slug: string;
}

export interface SearchRepository {
  /** `search.normalize_text`: the stems of a query, space-separated, as the documents are indexed. */
  normalize(text: string): Promise<string>;
  search(params: SearchParams): Promise<SearchPage>;
  facets(params: SearchParams): Promise<readonly FacetCount[]>;
  /** The documents of these products in every language, for display. */
  documentsOf(productIds: readonly string[]): Promise<readonly DocumentText[]>;
}
export const SEARCH_REPOSITORY = Symbol('SearchRepository');

export interface LexiconWord {
  /** As typed. */
  readonly word: string;
  /** As `search.normalize_text` spells it: what a query is compared with. */
  readonly stem: string;
}

export interface SynonymGroup {
  readonly id: string;
  readonly languageCode: string;
  readonly words: readonly LexiconWord[];
  readonly createdAt: Date;
}

export interface LexiconRepository {
  stopWords(language: string): Promise<readonly LexiconWord[]>;
  /** Replaces the language's list; words are normalised in the database and duplicates dropped. */
  replaceStopWords(
    language: string,
    words: readonly string[],
    createdBy: string | null,
  ): Promise<readonly LexiconWord[]>;
  synonymGroups(language: string): Promise<readonly SynonymGroup[]>;
  findSynonymGroup(id: string): Promise<SynonymGroup | undefined>;
  /** 409 `search.synonym_conflict` when a word already belongs to another group of the language. */
  createSynonymGroup(
    language: string,
    words: readonly string[],
    createdBy: string | null,
  ): Promise<SynonymGroup>;
  /** True when a group was deleted. */
  deleteSynonymGroup(id: string): Promise<boolean>;
  /** The stems of these words, in order, empty for a word with nothing to search for. */
  stemsOf(words: readonly string[]): Promise<readonly string[]>;
}
export const LEXICON_REPOSITORY = Symbol('LexiconRepository');

/** Platform's languages: bound to `Languages` from `modules/platform/index.ts`. */
export interface LanguageList {
  snapshot(): Promise<{ readonly defaultCode: string; readonly active: readonly string[] }>;
}
export const LANGUAGE_LIST = Symbol('LanguageList');

/** Where a product image is fetched from: bound to `CatalogImages` from `modules/catalog/index.ts`. */
export interface ImageLinks {
  url(storageKey: string): Promise<string>;
}
export const IMAGE_LINKS = Symbol('ImageLinks');

/** Bound to `Regions` from `modules/platform/index.ts`. */
export interface RegionCheck {
  isActive(code: string): Promise<boolean>;
}
export const REGION_CHECK = Symbol('RegionCheck');

export interface Paged<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

/** Catalog's public interface, read by the rebuild: every term and product, as copies with their current version. */
export interface CatalogReader {
  terms(): Promise<readonly TermCopy[]>;
  products(cursor: string | null, limit: number): Promise<Paged<ProductCopy>>;
}
export const CATALOG_READER = Symbol('CatalogReader');

/** Offers' public interface, read by the rebuild: every offer as a copy with its current event sequence. */
export interface OfferReader {
  offers(cursor: string | null, limit: number): Promise<Paged<OfferCopy>>;
}
export const OFFER_READER = Symbol('OfferReader');

/** `search.SearchPerformed` changes no data: the transient publisher, no outbox row. */
export interface TransientEvents {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly payload: Record<string, unknown>;
    readonly actor?: null;
  }): Promise<string | undefined>;
}
export const TRANSIENT_EVENTS = Symbol('TransientEvents');

/** The module's outbox, for `search.AuditRecorded`. */
export interface EventPublisher {
  publish(input: PublishInput<Record<string, unknown>>): Promise<void>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

/** Queues the rebuild job for the worker. */
export interface RebuildQueue {
  enqueue(): Promise<void>;
}
export const REBUILD_QUEUE = Symbol('RebuildQueue');
