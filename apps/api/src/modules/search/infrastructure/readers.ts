import type { CatalogProducts, CatalogTerms } from '../../catalog/index.js';
import type { OfferCatalog } from '../../offers/index.js';
import type { CatalogReader, OfferReader, Paged } from '../application/ports.js';
import {
  isTermKind,
  TERM_KINDS,
  type OfferCopy,
  type ProductCopy,
  type TermCopy,
} from '../domain/copies.js';

/** Catalog's public interface as the rebuild reads it: every term and product, at its current version. */
export class CatalogReaderAdapter implements CatalogReader {
  constructor(
    private readonly catalogTerms: CatalogTerms,
    private readonly catalogProducts: CatalogProducts,
  ) {}

  async terms(): Promise<readonly TermCopy[]> {
    const copies: TermCopy[] = [];
    for (const kind of TERM_KINDS) {
      const terms = await this.catalogTerms.list(kind, { includeDeleted: true });
      for (const term of terms) {
        if (!isTermKind(term.kind)) continue;
        copies.push({
          termId: term.id,
          kind: term.kind,
          code: term.code,
          parentId: term.parentId,
          position: term.position,
          deleted: term.deletedAt !== null,
          sequenceNumber: term.version,
          translations: term.translations.map((text) => ({
            languageCode: text.languageCode,
            name: text.name,
            slug: text.slug,
          })),
        });
      }
    }
    return copies;
  }

  async products(cursor: string | null, limit: number): Promise<Paged<ProductCopy>> {
    const page = await this.catalogProducts.list({
      includeDeleted: true,
      limit,
      ...(cursor === null ? {} : { cursor }),
    });
    return {
      items: page.products.map((product) => ({
        productId: product.id,
        status: product.status,
        deleted: product.deletedAt !== null,
        categoryId: product.categoryId,
        brandId: product.brandId,
        manufacturerId: product.manufacturerId,
        barcode: product.barcode,
        packQuantity: product.packQuantity,
        packUnitCode: product.packUnitCode,
        dispensingClass: product.dispensingClass,
        storageClass: product.storageClass,
        imageKey: product.images[0]?.storageKey ?? null,
        publishedAt: product.publishedAt,
        sequenceNumber: product.version,
        translations: product.translations.map((text) => ({
          languageCode: text.languageCode,
          name: text.name,
          slug: text.slug,
          description: text.description,
        })),
        speciesCodes: [...product.speciesCodes],
        ingredientIds: product.ingredients.map((item) => item.ingredientId),
      })),
      nextCursor: page.nextCursor,
    };
  }
}

/** Offers' public interface as the rebuild reads it. */
export class OfferReaderAdapter implements OfferReader {
  constructor(private readonly catalog: OfferCatalog) {}

  async offers(cursor: string | null, limit: number): Promise<Paged<OfferCopy>> {
    const page = await this.catalog.facts(cursor, limit);
    return {
      items: page.offers.map((offer) => ({
        offerId: offer.offerId,
        productId: offer.productId,
        sellable: offer.sellable,
        inStock: offer.inStock,
        unitPrice: offer.unitPrice,
        sellerScore: offer.sellerScore,
        regionCodes: [...offer.regionCodes],
        sequenceNumber: Math.max(1, offer.eventSequence),
      })),
      nextCursor: page.nextCursor,
    };
  }
}
