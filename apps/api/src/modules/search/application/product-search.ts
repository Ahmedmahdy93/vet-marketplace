import { scrubSearchTerm } from '@vet/analytics-events';
import { DomainError } from '@vet/contracts';
import { fallbackOrder, pickTranslation } from '@vet/i18n';
import { Money } from '@vet/money';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import type { ProductCopy, TermCopy } from '../domain/copies.js';
import { TermIndex } from '../domain/document.js';
import {
  barcodeOf,
  keptStems,
  MAX_QUERY_LENGTH,
  MIN_FUZZY_LENGTH,
  scriptOf,
  tsqueryOf,
} from '../domain/query.js';
import type { SearchLexicon } from './lexicon.js';
import type {
  DocumentText,
  FacetCount,
  ImageLinks,
  LanguageList,
  ProductCopiesRepository,
  RegionCheck,
  SearchHit,
  SearchParams,
  SearchRepository,
  SearchSort,
  SearchText,
  TermCopiesRepository,
  TransientEvents,
} from './ports.js';

export const SEARCH_PERFORMED_EVENT = 'search.SearchPerformed';

export interface SearchInput {
  readonly q?: string | undefined;
  /** The response language. */
  readonly language: string;
  readonly categoryId?: string | undefined;
  readonly brandId?: string | undefined;
  readonly manufacturerId?: string | undefined;
  readonly speciesCode?: string | undefined;
  readonly regionCode?: string | undefined;
  readonly availability: 'all' | 'available';
  readonly minPrice?: string | undefined;
  readonly maxPrice?: string | undefined;
  /** Default: relevance with a query, newest without. */
  readonly sort?: SearchSort | undefined;
  readonly page: number;
  readonly limit: number;
}

export interface TermLink {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface SearchResultItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  /** The language of the text: the one asked for unless it fell back. */
  readonly language: string;
  readonly image: string | null;
  readonly category: TermLink;
  readonly brand: TermLink | null;
  readonly pack: { quantity: number; unitCode: string; unitName: string } | null;
  readonly speciesCodes: readonly string[];
  readonly offers: {
    readonly count: number;
    readonly fromPrice: Money | null;
    readonly inStock: boolean;
  };
}

export interface FacetTerm extends TermLink {
  readonly count: number;
}

export interface FacetCode {
  readonly code: string;
  readonly name: string;
  readonly count: number;
}

export interface SearchFacets {
  readonly categories: readonly FacetTerm[];
  readonly brands: readonly FacetTerm[];
  readonly species: readonly FacetCode[];
}

export interface SearchResults {
  readonly query: string | null;
  readonly language: string;
  readonly sort: SearchSort;
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly pageCount: number;
  readonly products: readonly SearchResultItem[];
  readonly facets: SearchFacets;
}

/**
 * The storefront's search and browsing (spec: "search in Arabic and English, tolerant of
 * spelling variants, filter by brand, species and price"; architecture doc, "Search per
 * language"). A query becomes stems through the same function that indexed the documents, loses
 * its stop words, gains its synonyms, and is matched against the vectors of every language and,
 * for typos, against the names by trigram similarity; the barcode of a product matches exactly.
 * Offers are joined at query time, so a visitor in Cairo sees the prices and availability of the
 * offers that deliver there. Every query with text publishes `search.SearchPerformed`, scrubbed,
 * for the analytics counters.
 */
export class ProductSearch {
  constructor(
    private readonly repository: SearchRepository,
    private readonly products: ProductCopiesRepository,
    private readonly terms: TermCopiesRepository,
    private readonly lexicon: SearchLexicon,
    private readonly languages: LanguageList,
    private readonly images: ImageLinks,
    private readonly regions: RegionCheck,
    private readonly events: TransientEvents,
  ) {}

  async search(input: SearchInput): Promise<SearchResults> {
    const q = (input.q ?? '').trim().slice(0, MAX_QUERY_LENGTH);
    if (input.regionCode !== undefined && !(await this.regions.isActive(input.regionCode))) {
      throw new DomainError('search.unknown_region');
    }
    const text = q === '' ? null : await this.textOf(q);
    const categoryIds =
      input.categoryId === undefined
        ? null
        : [input.categoryId, ...(await this.terms.childCategoryIds(input.categoryId))];
    const sort = input.sort ?? (text === null ? 'newest' : 'relevance');
    const params: SearchParams = {
      text,
      categoryIds,
      brandId: input.brandId ?? null,
      manufacturerId: input.manufacturerId ?? null,
      speciesCode: input.speciesCode ?? null,
      regionCode: input.regionCode ?? null,
      availableOnly: input.availability === 'available',
      minPrice: input.minPrice === undefined ? null : Money.of(input.minPrice),
      maxPrice: input.maxPrice === undefined ? null : Money.of(input.maxPrice),
      sort,
      limit: input.limit,
      offset: (input.page - 1) * input.limit,
    };
    const page = await this.repository.search(params);
    const facets = page.total === 0 ? [] : await this.repository.facets(params);
    const { products, facetGroups } = await this.present(page.hits, facets, input.language);
    if (q !== '') await this.record(q, input, page.total);
    return {
      query: q === '' ? null : q,
      language: input.language,
      sort,
      total: page.total,
      page: input.page,
      limit: input.limit,
      pageCount: Math.ceil(page.total / input.limit),
      products,
      facets: facetGroups,
    };
  }

  /** Null when the text holds nothing a search could match. */
  private async textOf(q: string): Promise<SearchText | null> {
    const normalized = await this.repository.normalize(q);
    const stems = normalized.split(' ').filter((stem) => stem !== '');
    const lexicon = await this.lexicon.forQuery();
    const words = keptStems(stems, lexicon);
    const tsquery = tsqueryOf(stems, lexicon);
    const barcode = barcodeOf(q);
    const fuzzy = words.some((word) => word.length >= MIN_FUZZY_LENGTH);
    if (tsquery === null && barcode === null && !fuzzy) return null;
    return { tsquery, words, fuzzy, barcode };
  }

  private async present(
    hits: readonly SearchHit[],
    facets: readonly FacetCount[],
    language: string,
  ): Promise<{ products: SearchResultItem[]; facetGroups: SearchFacets }> {
    const ids = hits.map((hit) => hit.productId);
    const [snapshot, copies, documents] = await Promise.all([
      this.languages.snapshot(),
      this.products.find(ids),
      this.repository.documentsOf(ids),
    ]);
    const order = fallbackOrder(language, snapshot.defaultCode, snapshot.active);
    const byProduct = new Map(copies.map((copy) => [copy.productId, copy]));
    const termIds = new Set<string>();
    const unitCodes = new Set<string>();
    const speciesCodes = new Set<string>();
    for (const copy of copies) {
      termIds.add(copy.categoryId);
      if (copy.brandId !== null) termIds.add(copy.brandId);
      if (copy.packUnitCode !== null) unitCodes.add(copy.packUnitCode);
    }
    for (const facet of facets) {
      if (facet.facet === 'species') speciesCodes.add(facet.key);
      else termIds.add(facet.key);
    }
    const [terms, units, species] = await Promise.all([
      this.terms.find([...termIds]),
      this.terms.findByCodes('pack_unit', [...unitCodes]),
      this.terms.findByCodes('species', [...speciesCodes]),
    ]);
    const index = new TermIndex([...terms, ...units, ...species]);
    const nameOf = (term: TermCopy | undefined): string =>
      term === undefined ? '' : (pickTranslation(term.translations, order)?.name ?? '');
    const link = (id: string): TermLink => {
      const term = index.byId(id);
      const text = term === undefined ? undefined : pickTranslation(term.translations, order);
      return { id, name: text?.name ?? '', slug: text?.slug ?? '' };
    };
    const texts = new Map<string, DocumentText[]>();
    for (const document of documents) {
      const list = texts.get(document.productId) ?? [];
      list.push(document);
      texts.set(document.productId, list);
    }
    const products: SearchResultItem[] = [];
    for (const hit of hits) {
      const copy = byProduct.get(hit.productId);
      const text = pickTranslation(texts.get(hit.productId) ?? [], order);
      if (copy === undefined || text === undefined) continue;
      products.push(await this.item(hit, copy, text, index, link, nameOf));
    }
    const facetGroups: SearchFacets = {
      categories: facets
        .filter((facet) => facet.facet === 'category')
        .map((facet) => ({ ...link(facet.key), count: facet.count })),
      brands: facets
        .filter((facet) => facet.facet === 'brand')
        .map((facet) => ({ ...link(facet.key), count: facet.count })),
      species: facets
        .filter((facet) => facet.facet === 'species')
        .map((facet) => ({
          code: facet.key,
          name: nameOf(index.byCode('species', facet.key)) || facet.key,
          count: facet.count,
        })),
    };
    return { products, facetGroups };
  }

  private async item(
    hit: SearchHit,
    copy: ProductCopy,
    text: DocumentText,
    index: TermIndex,
    link: (id: string) => TermLink,
    nameOf: (term: TermCopy | undefined) => string,
  ): Promise<SearchResultItem> {
    const unitName =
      copy.packUnitCode === null ? '' : nameOf(index.byCode('pack_unit', copy.packUnitCode));
    return {
      id: copy.productId,
      name: text.name,
      slug: text.slug,
      language: text.languageCode,
      image: copy.imageKey === null ? null : await this.images.url(copy.imageKey),
      category: link(copy.categoryId),
      brand: copy.brandId === null ? null : link(copy.brandId),
      pack:
        copy.packQuantity === null || copy.packUnitCode === null
          ? null
          : {
              quantity: copy.packQuantity,
              unitCode: copy.packUnitCode,
              unitName: unitName === '' ? copy.packUnitCode : unitName,
            },
      speciesCodes: [...copy.speciesCodes],
      offers: { count: hit.offerCount, fromPrice: hit.fromPrice, inStock: hit.inStock },
    };
  }

  /** `search.SearchPerformed`, without actor or session, with the term scrubbed (architecture doc, "Analytics"). */
  private async record(q: string, input: SearchInput, total: number): Promise<void> {
    const term = scrubSearchTerm(q);
    if (term === null) return;
    await this.events.publish({
      type: SEARCH_PERFORMED_EVENT,
      aggregateType: 'search_query',
      aggregateId: uuidv7(),
      actor: null,
      payload: {
        term,
        script: scriptOf(q),
        language: input.language,
        regionCode: input.regionCode ?? null,
        resultCount: total,
        page: input.page,
        filters: {
          categoryId: input.categoryId ?? null,
          brandId: input.brandId ?? null,
          manufacturerId: input.manufacturerId ?? null,
          speciesCode: input.speciesCode ?? null,
          availability: input.availability,
        },
      },
    });
  }
}
