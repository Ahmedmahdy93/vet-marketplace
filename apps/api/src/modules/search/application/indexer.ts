import { fallbackOrder } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { OfferCopy, ProductCopy, TermCopy } from '../domain/copies.js';
import { buildDocuments, type LanguageOrder, TermIndex } from '../domain/document.js';
import type {
  ApplyMode,
  DocumentsRepository,
  LanguageList,
  OfferCopiesRepository,
  ProductCopiesRepository,
  TermCopiesRepository,
} from './ports.js';

export type ApplyOutcome = 'applied' | 'stale';

/**
 * Keeps the read copies and rebuilds the documents they feed (architecture doc, "Search per
 * language"): a product event replaces the product's documents, a term event those of every
 * product naming the term, an offer event touches no document (offers are joined at query time).
 * Every copy follows the sequence rule, so a redelivered or out-of-order event changes nothing.
 */
export class SearchIndexer {
  constructor(
    private readonly terms: TermCopiesRepository,
    private readonly products: ProductCopiesRepository,
    private readonly offers: OfferCopiesRepository,
    private readonly documents: DocumentsRepository,
    private readonly languages: LanguageList,
    private readonly uow: UnitOfWork,
  ) {}

  async applyProduct(copy: ProductCopy, mode: ApplyMode = 'newer'): Promise<ApplyOutcome> {
    return this.uow.run(async () => {
      if (!(await this.products.apply(copy, mode))) return 'stale';
      await this.reindex([copy.productId]);
      return 'applied';
    });
  }

  /** Returns how many products were rebuilt. */
  async applyTerm(copy: TermCopy, mode: ApplyMode = 'newer'): Promise<ApplyOutcome | number> {
    return this.uow.run(async () => {
      if (!(await this.terms.apply(copy, mode))) return 'stale';
      const ids = await this.products.idsNamingTerm(copy);
      await this.reindex(ids);
      return ids.length;
    });
  }

  async applyOffer(copy: OfferCopy, mode: ApplyMode = 'newer'): Promise<ApplyOutcome> {
    return this.uow.run(async () => ((await this.offers.apply(copy, mode)) ? 'applied' : 'stale'));
  }

  /** Rebuilds the documents of these products from the copies, inside the caller's transaction; returns how many documents were written. */
  async reindex(productIds: readonly string[], terms?: TermIndex): Promise<number> {
    if (productIds.length === 0) return 0;
    const [products, index, orderFor] = await Promise.all([
      this.products.find(productIds),
      terms ?? this.termIndex(),
      this.languageOrder(),
    ]);
    const found = new Set<string>();
    let written = 0;
    for (const product of products) {
      found.add(product.productId);
      const documents = buildDocuments(product, index, orderFor);
      await this.documents.replace(product.productId, documents);
      written += documents.length;
    }
    for (const id of productIds) {
      if (!found.has(id)) await this.documents.replace(id, []);
    }
    return written;
  }

  async languageOrder(): Promise<LanguageOrder> {
    const snapshot = await this.languages.snapshot();
    return (language) => fallbackOrder(language, snapshot.defaultCode, snapshot.active);
  }

  async termIndex(): Promise<TermIndex> {
    return new TermIndex(await this.terms.all());
  }
}
