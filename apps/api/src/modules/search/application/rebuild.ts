import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { SearchIndexer } from './indexer.js';
import type {
  CatalogReader,
  OfferCopiesRepository,
  OfferReader,
  ProductCopiesRepository,
  TermCopiesRepository,
} from './ports.js';

export interface RebuildReport {
  readonly terms: number;
  readonly products: number;
  readonly offers: number;
  readonly documents: number;
}

const PAGE = 200;
const BATCH = 100;

/**
 * Re-projects the whole index from Catalog's and Offers' public interfaces: the copies are
 * refreshed at their current versions (a copy already ahead is left alone, so an event in flight
 * still applies in order), then every product's documents are rebuilt. For a fresh database, a
 * consumer that was added after the events were published, or a replay after a failure.
 */
export class SearchRebuild {
  constructor(
    private readonly catalog: CatalogReader,
    private readonly offerReader: OfferReader,
    private readonly terms: TermCopiesRepository,
    private readonly products: ProductCopiesRepository,
    private readonly offers: OfferCopiesRepository,
    private readonly indexer: SearchIndexer,
    private readonly uow: UnitOfWork,
  ) {}

  async run(): Promise<RebuildReport> {
    const termCopies = await this.catalog.terms();
    await this.uow.run(async () => {
      for (const copy of termCopies) await this.terms.apply(copy, 'same_or_newer');
    });
    let products = 0;
    let cursor: string | null = null;
    do {
      const page = await this.catalog.products(cursor, PAGE);
      await this.uow.run(async () => {
        for (const copy of page.items) await this.products.apply(copy, 'same_or_newer');
      });
      products += page.items.length;
      cursor = page.nextCursor;
    } while (cursor !== null);
    let offers = 0;
    cursor = null;
    do {
      const page = await this.offerReader.offers(cursor, PAGE);
      await this.uow.run(async () => {
        for (const copy of page.items) await this.offers.apply(copy, 'same_or_newer');
      });
      offers += page.items.length;
      cursor = page.nextCursor;
    } while (cursor !== null);
    const ids = await this.products.allIds();
    const index = await this.indexer.termIndex();
    let documents = 0;
    for (let start = 0; start < ids.length; start += BATCH) {
      const batch = ids.slice(start, start + BATCH);
      documents += await this.uow.run(() => this.indexer.reindex(batch, index));
    }
    return { terms: termCopies.length, products, offers, documents };
  }
}
