import { DomainError } from '@vet/contracts';
import { formatCsv } from '@vet/csv';
import { productHeader, type ProductLabels, productRecord } from '../domain/product-csv.js';
import { termHeader, termRecord } from '../domain/term-csv.js';
import { TermIndex } from '../domain/term-index.js';
import { TERM_KINDS, type TermKind } from '../domain/term.js';
import type {
  ImageUrls,
  LanguageDirectory,
  ProductListFilter,
  ProductsRepository,
  TermsRepository,
} from './ports.js';

/** The list filters an export takes: the admin list's, without paging. */
export type ProductExportFilter = Omit<ProductListFilter, 'includeDeleted' | 'cursor' | 'limit'>;

export interface ExportOptions {
  /** The languages to write columns for; every active language when left out. */
  readonly languages?: readonly string[] | undefined;
  /** The request language: how references (a category's slug, a manufacturer's name) are written. */
  readonly language: string;
  /** The header line only: the file to fill in. */
  readonly template?: boolean | undefined;
}

const PAGE = 200;

/**
 * CSV export for the catalog: the same columns the import takes, so a file goes out, gets edited
 * or translated, and comes back. References are written the way a person would type them: a
 * code, a slug or a name in the request language, falling back like every read.
 */
export class CatalogExport {
  constructor(
    private readonly products: ProductsRepository,
    private readonly terms: TermsRepository,
    private readonly languages: LanguageDirectory,
    private readonly imageUrls: ImageUrls,
  ) {}

  async exportProducts(filter: ProductExportFilter, options: ExportOptions): Promise<string> {
    const languages = await this.columnLanguages(options.languages);
    const records: string[][] = [productHeader(languages)];
    if (options.template === true) return formatCsv(records);
    const order = await this.languages.order(options.language);
    const indexes = await this.termIndexes();
    const label = (kind: TermKind, id: string): string => {
      const term = indexes[kind].get(id);
      return term === undefined ? id : TermIndex.label(term, order);
    };
    // Image links are resolved a page at a time, before its rows are written.
    const links = new Map<string, string>();
    const labels: ProductLabels = {
      category: (id) => label('category', id),
      brand: (id) => label('brand', id),
      manufacturer: (id) => label('manufacturer', id),
      packUnit: (code) => code,
      species: (code) => code,
      ingredient: (id) => label('active_ingredient', id),
      image: (storageKey) => links.get(storageKey) ?? storageKey,
    };
    let cursor: string | undefined;
    do {
      const page = await this.products.list({
        ...filter,
        includeDeleted: false,
        cursor,
        limit: PAGE,
      });
      links.clear();
      const keys = page.products.flatMap((product) =>
        product.images.map((image) => image.storageKey),
      );
      const urls = await Promise.all(keys.map((key) => this.imageUrls.url(key)));
      for (const [at, key] of keys.entries()) links.set(key, urls[at] ?? key);
      for (const product of page.products) {
        records.push(productRecord(product, languages, labels));
      }
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return formatCsv(records);
  }

  async exportTerms(kind: TermKind, options: ExportOptions): Promise<string> {
    const languages = await this.columnLanguages(options.languages);
    const records: string[][] = [termHeader(kind, languages)];
    if (options.template === true) return formatCsv(records);
    const order = await this.languages.order(options.language);
    const terms = await this.terms.list(kind, { includeDeleted: false });
    const parents =
      kind === 'category'
        ? TermIndex.of(terms)
        : TermIndex.of(await this.terms.list('category', { includeDeleted: false }));
    const parentLabel = (id: string): string => {
      const parent = parents.get(id);
      return parent === undefined ? id : TermIndex.label(parent, order);
    };
    for (const term of terms) {
      records.push(termRecord(kind, term, languages, parentLabel));
    }
    return formatCsv(records);
  }

  /** The languages asked for, each an active one; all of them when none is. */
  private async columnLanguages(requested: readonly string[] | undefined): Promise<string[]> {
    const { active } = await this.languages.snapshot();
    if (requested === undefined) return [...active];
    const languages: string[] = [];
    for (const language of requested) {
      if (!active.includes(language)) {
        throw new DomainError('catalog.unknown_language', { language });
      }
      if (!languages.includes(language)) languages.push(language);
    }
    return languages;
  }

  private async termIndexes(): Promise<Record<TermKind, TermIndex>> {
    const lists = await Promise.all(
      TERM_KINDS.map((kind) => this.terms.list(kind, { includeDeleted: false })),
    );
    return Object.fromEntries(
      TERM_KINDS.map((kind, at) => [kind, TermIndex.of(lists[at] ?? [])]),
    ) as Record<TermKind, TermIndex>;
  }
}
