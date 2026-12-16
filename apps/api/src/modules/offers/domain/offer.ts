import { DomainError, type DomainErrorItem } from '@vet/contracts';
import type { Language } from '@vet/i18n';
import { Money } from '@vet/money';
import type { SellerCopy } from './seller-copy.js';

export const OFFER_STATUSES = ['active', 'paused', 'withdrawn'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const OFFER_COMMANDS = ['pause', 'resume', 'withdraw'] as const;
export type OfferCommand = (typeof OFFER_COMMANDS)[number];

export function isOfferStatus(value: string): value is OfferStatus {
  return (OFFER_STATUSES as readonly string[]).includes(value);
}

/**
 * How an offer's status moves (architecture doc: withdrawn replaces soft delete, so a withdrawn
 * offer stays withdrawn and the seller makes a new one).
 */
export const TRANSITIONS: Readonly<
  Record<OfferCommand, { readonly from: readonly OfferStatus[]; readonly to: OfferStatus }>
> = {
  pause: { from: ['active'], to: 'paused' },
  resume: { from: ['paused'], to: 'active' },
  withdraw: { from: ['active', 'paused'], to: 'withdrawn' },
};

/** The status after `command`, or undefined when the command does not apply to `status`. */
export function nextStatus(status: OfferStatus, command: OfferCommand): OfferStatus | undefined {
  const transition = TRANSITIONS[command];
  return transition.from.includes(status) ? transition.to : undefined;
}

export const MAX_PRICE_TIERS = 10;
export const MAX_QUANTITY = 1_000_000;
export const MAX_LEAD_TIME_DAYS = 365;

export interface Offer {
  readonly id: string;
  /** Catalog's product id. */
  readonly productId: string;
  /** Sellers' seller id. */
  readonly sellerId: string;
  readonly status: OfferStatus;
  readonly unitPrice: Money;
  /** The fewest packs a buyer may order. */
  readonly minOrderQuantity: number;
  /** Days from the order to the shipment. */
  readonly leadTimeDays: number;
  /** The earliest expiry date of the stock on offer, YYYY-MM-DD. */
  readonly expiryFrom: string | null;
  /** The latest expiry date of the stock on offer, YYYY-MM-DD. */
  readonly expiryTo: string | null;
  /** Text the seller wrote, shown as written. */
  readonly note: string | null;
  readonly noteLanguage: Language | null;
  /** The optimistic lock; stock changes never touch it. */
  readonly version: number;
  /** Numbers the offer's events: the last `OfferChanged` carried it, the next one will exceed it. */
  readonly eventSequence: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** From `minQuantity` packs, the unit price is `unitPrice`. */
export interface PriceTier {
  readonly minQuantity: number;
  readonly unitPrice: Money;
}

export interface StockLevel {
  /** What sits on the seller's shelf. */
  readonly onHand: number;
  /** What checkouts hold; never above onHand. */
  readonly reserved: number;
  /** The weighted cost of own stock, kept by receipts; null for marketplace sellers. */
  readonly averageCost: Money | null;
  /** StockLow is published when the available quantity falls to this or below. */
  readonly lowStockThreshold: number;
}

/** What buyers can still order. */
export function availableQuantity(stock: StockLevel): number {
  return Math.max(0, stock.onHand - stock.reserved);
}

export function isInStock(stock: StockLevel): boolean {
  return availableQuantity(stock) > 0;
}

export function isLowStock(stock: StockLevel): boolean {
  return availableQuantity(stock) <= stock.lowStockThreshold;
}

/** The price of one pack for an order quantity, and the tier that set it (null: the offer's own price). */
export interface QuantityPrice {
  readonly unitPrice: Money;
  readonly tierMinQuantity: number | null;
}

/**
 * The price per pack for `quantity` packs: the tier with the largest minimum the quantity reaches,
 * else the offer's price. The tier rule makes that tier the cheapest one reached.
 */
export function priceFor(
  offer: Pick<Offer, 'unitPrice'>,
  tiers: readonly PriceTier[],
  quantity: number,
): QuantityPrice {
  let reached: PriceTier | undefined;
  for (const tier of tiers) {
    if (
      tier.minQuantity <= quantity &&
      (reached === undefined || tier.minQuantity > reached.minQuantity)
    ) {
      reached = tier;
    }
  }
  return reached === undefined
    ? { unitPrice: offer.unitPrice, tierMinQuantity: null }
    : { unitPrice: reached.unitPrice, tierMinQuantity: reached.minQuantity };
}

/** A tier as the request sent it, with its position for the error pointer. */
export interface PriceTierInput {
  readonly minQuantity: number;
  readonly unitPrice: Money;
}

/**
 * The tier rule (architecture doc, "Core tables"): each tier must cost less per unit than the
 * offer's unit price and than every smaller tier, and no two tiers start at the same quantity.
 * Returns the tiers sorted by quantity; throws 422 with a pointer to the offending tier.
 */
export function priceTiersOf(
  unitPrice: Money,
  tiers: readonly PriceTierInput[],
): readonly PriceTier[] {
  const indexed = tiers.map((tier, index) => ({ ...tier, index }));
  indexed.sort((a, b) => a.minQuantity - b.minQuantity || a.index - b.index);
  let previous: (PriceTier & { readonly index: number }) | undefined;
  for (const tier of indexed) {
    if (previous?.minQuantity === tier.minQuantity) {
      throw new DomainError('offers.duplicate_price_tier', { minQuantity: tier.minQuantity }, [
        {
          pointer: `/priceTiers/${String(tier.index)}/minQuantity`,
          code: 'offers.duplicate_price_tier',
          params: { minQuantity: tier.minQuantity },
        },
      ]);
    }
    const ceiling = previous?.unitPrice ?? unitPrice;
    if (!tier.unitPrice.lt(ceiling)) {
      const item: DomainErrorItem = {
        pointer: `/priceTiers/${String(tier.index)}/unitPrice`,
        code: 'offers.invalid_price_tiers',
        params: { minQuantity: tier.minQuantity },
      };
      throw new DomainError('offers.invalid_price_tiers', { minQuantity: tier.minQuantity }, [
        item,
      ]);
    }
    previous = tier;
  }
  return indexed.map((tier) => ({ minQuantity: tier.minQuantity, unitPrice: tier.unitPrice }));
}

/** 422 `offers.invalid_expiry` when the latest expiry date is before the earliest. */
export function checkExpiry(expiryFrom: string | null, expiryTo: string | null): void {
  if (expiryFrom !== null && expiryTo !== null && expiryTo < expiryFrom) {
    throw new DomainError('offers.invalid_expiry', undefined, [
      { pointer: '/expiryTo', code: 'offers.invalid_expiry' },
    ]);
  }
}

/** 422 `offers.invalid_price` for a price that is not above zero or has more than two decimals. */
export function priceOf(raw: string, field: string, pointer?: string): Money {
  let price: Money;
  try {
    price = Money.of(raw);
  } catch {
    throw invalidPrice(field, pointer);
  }
  if (price.isNegative() || price.isZero() || !price.round(2).eq(price)) {
    throw invalidPrice(field, pointer);
  }
  return price;
}

function invalidPrice(field: string, pointer: string | undefined): DomainError {
  return new DomainError('offers.invalid_price', { field }, [
    {
      ...(pointer === undefined ? {} : { pointer }),
      code: 'offers.invalid_price',
      params: { field },
    },
  ]);
}

/**
 * The one check every reader applies (architecture doc, "Best offer"): an offer passes only if
 * it and its seller are active and the seller delivers to the buyer's governorate. With no
 * governorate chosen yet (null) the delivery part is skipped, and the caller says so.
 */
export function canSell(
  offer: Pick<Offer, 'status'>,
  seller: SellerCopy | undefined,
  regionCode: string | null,
): boolean {
  if (offer.status !== 'active' || seller?.status !== 'active') return false;
  return regionCode === null || seller.zones.some((zone) => zone.regionCode === regionCode);
}

/** The governorates where `canSell()` passes the offer: every zone of an active seller of an active offer. */
export function sellableRegions(
  offer: Pick<Offer, 'status'>,
  seller: SellerCopy | undefined,
): readonly string[] {
  if (!canSell(offer, seller, null) || seller === undefined) return [];
  return seller.zones.map((zone) => zone.regionCode);
}

/** What the ranking looks at. */
export interface Rankable {
  readonly offer: Pick<Offer, 'id' | 'unitPrice'>;
  readonly inStock: boolean;
  readonly seller: Pick<SellerCopy, 'score'>;
}

/**
 * The pure ranking (architecture doc, "Best offer"): in stock first, then the lowest unit price,
 * then the seller's score; the id breaks the last ties so pages are stable.
 */
export function compareOffers(a: Rankable, b: Rankable): number {
  if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
  const byPrice = Money.compare(a.offer.unitPrice, b.offer.unitPrice);
  if (byPrice !== 0) return byPrice;
  if (a.seller.score !== b.seller.score) return b.seller.score - a.seller.score;
  return a.offer.id < b.offer.id ? -1 : a.offer.id > b.offer.id ? 1 : 0;
}

export function rankOffers<T extends Rankable>(offers: readonly T[]): T[] {
  return [...offers].sort(compareOffers);
}

/**
 * The payload of `offers.OfferChanged`: the offer's whole state, what its seller's copy says,
 * and the governorates where the offer passes `canSell()`, so Search and the storefront need
 * no second lookup. Never the seller's legal details, which this module does not hold.
 */
export function offerEventPayload(
  offer: Offer,
  tiers: readonly PriceTier[],
  stock: StockLevel,
  seller: SellerCopy | undefined,
): Record<string, unknown> {
  const regionCodes = sellableRegions(offer, seller);
  return {
    offerId: offer.id,
    productId: offer.productId,
    sellerId: offer.sellerId,
    status: offer.status,
    unitPrice: offer.unitPrice.toJSON(),
    priceTiers: tiers.map((tier) => ({
      minQuantity: tier.minQuantity,
      unitPrice: tier.unitPrice.toJSON(),
    })),
    minOrderQuantity: offer.minOrderQuantity,
    leadTimeDays: offer.leadTimeDays,
    expiryFrom: offer.expiryFrom,
    expiryTo: offer.expiryTo,
    available: availableQuantity(stock),
    inStock: isInStock(stock),
    seller:
      seller === undefined
        ? null
        : {
            name: seller.name,
            status: seller.status,
            score: seller.score,
            isPlatform: seller.isPlatform,
            regionCode: seller.regionCode,
            minOrderValue: seller.minOrderValue.toJSON(),
          },
    regionCodes,
    sellable: regionCodes.length > 0,
  };
}

/** The payload of `offers.StockLow`: enough for a message to the seller, nothing personal. */
export function stockLowPayload(offer: Offer, stock: StockLevel): Record<string, unknown> {
  return {
    offerId: offer.id,
    productId: offer.productId,
    sellerId: offer.sellerId,
    available: availableQuantity(stock),
    threshold: stock.lowStockThreshold,
  };
}
