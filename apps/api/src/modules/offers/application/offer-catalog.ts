import { DomainError } from '@vet/contracts';
import type { Money } from '@vet/money';
import {
  canSell,
  isInStock,
  type Offer,
  type OfferStatus,
  type PriceTier,
  rankOffers,
  sellableRegions,
} from '../domain/offer.js';
import type { SellerCopy, SellerZone } from '../domain/seller-copy.js';
import type {
  OffersRepository,
  PriceTiersRepository,
  RegionCheck,
  SellerCopiesRepository,
  StockRepository,
} from './ports.js';

/** An offer as the storefront shows it: passed `canSell()`, with its seller and the delivery to the buyer's governorate. */
export interface PublicOffer {
  readonly offer: Offer;
  readonly tiers: readonly PriceTier[];
  readonly inStock: boolean;
  readonly seller: SellerCopy;
  /** How the seller delivers to the requested governorate; null when none was requested. */
  readonly zone: SellerZone | null;
}

export interface BestOffer {
  readonly productId: string;
  /** How many offers pass for the product. */
  readonly offerCount: number;
  readonly best: PublicOffer | undefined;
}

export const MAX_BEST_OFFER_PRODUCTS = 48;

/**
 * Offers as buyers see them (architecture doc, "Best offer"): the one `canSell()` check hides
 * every offer of a seller that is not active or does not deliver to the buyer's governorate,
 * and the pure ranking orders the rest. Read from this module's own copies of the sellers, so a
 * product page costs three reads and no call into Sellers.
 */
/**
 * What another module keeps of an offer (Search's read copy), read directly for a rebuild:
 * the same facts `offers.OfferChanged` carries, with the sequence its last event had.
 */
export interface OfferFacts {
  readonly offerId: string;
  readonly productId: string;
  readonly sellerId: string;
  readonly status: OfferStatus;
  readonly unitPrice: Money;
  readonly inStock: boolean;
  /** Whether `canSell()` passes anywhere: offer and seller active, with at least one governorate. */
  readonly sellable: boolean;
  readonly regionCodes: readonly string[];
  readonly sellerScore: number;
  readonly eventSequence: number;
}

export interface OfferFactsPage {
  readonly offers: readonly OfferFacts[];
  readonly nextCursor: string | null;
}

export class OfferCatalog {
  constructor(
    private readonly offers: OffersRepository,
    private readonly tiers: PriceTiersRepository,
    private readonly stock: StockRepository,
    private readonly sellers: SellerCopiesRepository,
    private readonly regions: RegionCheck,
  ) {}

  /** The offers on one product that pass, ranked. `regionCode` null: every active seller's, with no delivery shown. */
  async forProduct(productId: string, regionCode: string | null): Promise<readonly PublicOffer[]> {
    await this.requireRegion(regionCode);
    const candidates = await this.candidates([productId], regionCode);
    return rankOffers(candidates);
  }

  /** The best offer and the count of passing offers for each product, for lists and cards. */
  async bestFor(
    productIds: readonly string[],
    regionCode: string | null,
  ): Promise<readonly BestOffer[]> {
    await this.requireRegion(regionCode);
    const unique = [...new Set(productIds)];
    const candidates = await this.candidates(unique, regionCode);
    const byProduct = new Map<string, PublicOffer[]>();
    for (const candidate of candidates) {
      const list = byProduct.get(candidate.offer.productId) ?? [];
      list.push(candidate);
      byProduct.set(candidate.offer.productId, list);
    }
    return unique.map((productId) => {
      const ranked = rankOffers(byProduct.get(productId) ?? []);
      return { productId, offerCount: ranked.length, best: ranked[0] };
    });
  }

  private async requireRegion(regionCode: string | null): Promise<void> {
    if (regionCode !== null && !(await this.regions.isActive(regionCode))) {
      throw new DomainError('offers.unknown_region');
    }
  }

  private async candidates(
    productIds: readonly string[],
    regionCode: string | null,
  ): Promise<readonly PublicOffer[]> {
    if (productIds.length === 0) return [];
    const offers = await this.offers.listActiveByProducts(productIds);
    if (offers.length === 0) return [];
    const ids = offers.map((offer) => offer.id);
    const [tiers, stock, sellers] = await Promise.all([
      this.tiers.listForOffers(ids),
      this.stock.findForOffers(ids),
      this.sellers.findMany([...new Set(offers.map((offer) => offer.sellerId))]),
    ]);
    const passing: PublicOffer[] = [];
    for (const offer of offers) {
      const seller = sellers.get(offer.sellerId);
      if (seller === undefined || !canSell(offer, seller, regionCode)) continue;
      const level = stock.get(offer.id);
      if (level === undefined) continue;
      passing.push({
        offer,
        tiers: tiers.get(offer.id) ?? [],
        inStock: isInStock(level),
        seller,
        zone:
          regionCode === null
            ? null
            : (seller.zones.find((zone) => zone.regionCode === regionCode) ?? null),
      });
    }
    return passing;
  }
  /** Every offer in id order, `limit` at a time: how Search rebuilds its copy without the events. */
  async facts(cursor: string | null, limit: number): Promise<OfferFactsPage> {
    const rows = await this.offers.listAll(cursor, limit + 1);
    const page = rows.slice(0, limit);
    const [stock, sellers] = await Promise.all([
      this.stock.findForOffers(page.map((offer) => offer.id)),
      this.sellers.findMany([...new Set(page.map((offer) => offer.sellerId))]),
    ]);
    const last = page.at(-1);
    return {
      offers: page.map((offer) => {
        const seller = sellers.get(offer.sellerId);
        const level = stock.get(offer.id);
        const regionCodes = sellableRegions(offer, seller);
        return {
          offerId: offer.id,
          productId: offer.productId,
          sellerId: offer.sellerId,
          status: offer.status,
          unitPrice: offer.unitPrice,
          inStock: level === undefined ? false : isInStock(level),
          sellable: regionCodes.length > 0,
          regionCodes,
          sellerScore: seller?.score ?? 50,
          eventSequence: offer.eventSequence,
        };
      }),
      nextCursor: rows.length > limit && last !== undefined ? last.id : null,
    };
  }
}
