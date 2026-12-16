import { formatCsv } from '@vet/csv';
import { pickTranslation } from '@vet/i18n';
import { offerHeader, type OfferProductLabel, offerRecord } from '../domain/offer-csv.js';
import type { OfferStatus } from '../domain/offer.js';
import type { LanguageOrder, OffersRepository, ProductLookup } from './ports.js';
import type { SellerOffers } from './seller-offers.js';

export interface OfferExportOptions {
  /** The request language: which name of a product is written. */
  readonly language: string;
  /** Only offers in this status; every offer that is not withdrawn when left out. */
  readonly status?: OfferStatus | undefined;
  /** The header line only: the file to fill in. */
  readonly template?: boolean | undefined;
}

const PAGE = 200;
/** Products are read in chunks this size, like the admin list takes ids. */
const PRODUCT_CHUNK = 100;

/**
 * A seller's offers as a CSV file: the columns the import takes, the count on hand written into
 * both stock columns, and the product's barcode and name beside each row so the sheet reads on
 * its own. A file goes out, gets counted or repriced in a spreadsheet, and comes back.
 */
export class OfferExport {
  constructor(
    private readonly offers: OffersRepository,
    private readonly states: SellerOffers,
    private readonly products: ProductLookup,
    private readonly languages: LanguageOrder,
  ) {}

  async exportSeller(sellerId: string, options: OfferExportOptions): Promise<string> {
    const records: string[][] = [offerHeader()];
    if (options.template === true) return formatCsv(records);
    const order = await this.languages.order(options.language);
    let cursor: string | undefined;
    do {
      const rows = await this.offers.list({
        sellerId,
        status: options.status,
        live: options.status === undefined,
        cursor,
        limit: PAGE,
      });
      const page = rows.slice(0, PAGE);
      const states = await this.states.states(page);
      const labels = await this.labels([...new Set(page.map((offer) => offer.productId))], order);
      for (const state of states) {
        records.push(
          offerRecord(state, labels.get(state.offer.productId) ?? { barcode: null, name: '' }),
        );
      }
      cursor = rows.length > PAGE ? page.at(-1)?.id : undefined;
    } while (cursor !== undefined);
    return formatCsv(records);
  }

  /** The barcode and the best name for the reader of every product, deleted ones included. */
  private async labels(
    productIds: readonly string[],
    order: readonly string[],
  ): Promise<ReadonlyMap<string, OfferProductLabel>> {
    const labels = new Map<string, OfferProductLabel>();
    for (let at = 0; at < productIds.length; at += PRODUCT_CHUNK) {
      const ids = productIds.slice(at, at + PRODUCT_CHUNK);
      const { products } = await this.products.list({
        includeDeleted: true,
        ids,
        limit: ids.length,
      });
      for (const product of products) {
        labels.set(product.id, {
          barcode: product.barcode,
          name: pickTranslation(product.translations, order)?.name ?? '',
        });
      }
    }
    return labels;
  }
}
