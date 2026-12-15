import type { Language } from '@vet/i18n';
import type { Money } from '@vet/money';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type { Principal } from '../../../shared/auth/principal.js';
import type { Offer, OfferStatus, PriceTier, StockLevel } from '../domain/offer.js';
import type { SellerCopy } from '../domain/seller-copy.js';
import type { ReservationStatus, StockChange, StockReservation } from '../domain/reservation.js';
import type { StockReceipt } from '../domain/stock-receipt.js';

export interface NewOffer {
  readonly productId: string;
  readonly sellerId: string;
  readonly unitPrice: Money;
  readonly minOrderQuantity: number;
  readonly leadTimeDays: number;
  readonly expiryFrom: string | null;
  readonly expiryTo: string | null;
  readonly note: string | null;
  readonly noteLanguage: Language | null;
}

/** A field left undefined stays as it is. */
export interface OfferChanges {
  readonly unitPrice?: Money | undefined;
  readonly minOrderQuantity?: number | undefined;
  readonly leadTimeDays?: number | undefined;
  readonly expiryFrom?: string | null | undefined;
  readonly expiryTo?: string | null | undefined;
  readonly note?: { readonly text: string; readonly language: Language } | null | undefined;
}

export interface OfferFilter {
  readonly sellerId?: string | undefined;
  readonly productId?: string | undefined;
  readonly status?: OfferStatus | undefined;
  /** Only offers that are not withdrawn. */
  readonly live?: boolean | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface OffersRepository {
  /** 409 `offers.offer_already_exists` when the seller has a live offer on the product. */
  insert(offer: NewOffer): Promise<Offer>;
  find(id: string): Promise<Offer | undefined>;
  /** The offers with these ids, withdrawn too, by id; unknown ids are left out. */
  findMany(ids: readonly string[]): Promise<ReadonlyMap<string, Offer>>;
  /** The seller's offer on the product that is not withdrawn, if any. */
  findLive(sellerId: string, productId: string): Promise<Offer | undefined>;
  /** Newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: OfferFilter): Promise<readonly Offer[]>;
  /** The active offers on these products, for the storefront. */
  listActiveByProducts(productIds: readonly string[]): Promise<readonly Offer[]>;
  /** Every offer of the seller that is not withdrawn, for republishing. */
  listLiveBySeller(sellerId: string): Promise<readonly Offer[]>;
  /** Every offer, withdrawn too, by id from after `cursor`: for another module's rebuild. */
  listAll(cursor: string | null, limit: number): Promise<readonly Offer[]>;
  /** Applies the changes and bumps `version` when it still equals `expectedVersion`; undefined when it does not. */
  update(
    id: string,
    changes: OfferChanges,
    expectedVersion: number,
    now: Date,
  ): Promise<Offer | undefined>;
  /** Moves the status when it still is one of `from` and the version still is `expectedVersion`. */
  setStatus(
    id: string,
    from: readonly OfferStatus[],
    to: OfferStatus,
    expectedVersion: number,
    now: Date,
  ): Promise<Offer | undefined>;
  /** The next number for an event of the offer; grows with every event and never touches `version`. */
  nextEventSequence(id: string): Promise<number>;
  /** Every offer on the product, withdrawn too: what a merge moves. */
  listByProduct(productId: string): Promise<readonly Offer[]>;
  /** Puts the offer on another product (the one its product was merged into); bumps `version`. */
  moveToProduct(id: string, productId: string, now: Date): Promise<Offer | undefined>;
}

export interface PriceTiersRepository {
  list(offerId: string): Promise<readonly PriceTier[]>;
  listForOffers(offerIds: readonly string[]): Promise<ReadonlyMap<string, readonly PriceTier[]>>;
  replace(offerId: string, tiers: readonly PriceTier[]): Promise<void>;
}

export interface StockRepository {
  insert(offerId: string, onHand: number, lowStockThreshold: number): Promise<StockLevel>;
  find(offerId: string): Promise<StockLevel | undefined>;
  findForOffers(offerIds: readonly string[]): Promise<ReadonlyMap<string, StockLevel>>;
  /** Reads the row and locks it for the transaction, so the count moves once at a time. */
  lock(offerId: string): Promise<StockLevel | undefined>;
  setOnHand(offerId: string, onHand: number, now: Date): Promise<StockLevel>;
  setThreshold(offerId: string, lowStockThreshold: number, now: Date): Promise<StockLevel>;
  /** After a receipt of own stock: the new count and the weighted average cost together. */
  receive(offerId: string, onHand: number, averageCost: Money, now: Date): Promise<StockLevel>;
  /**
   * Raises `reserved` by `quantity` only while that many packs are available (architecture doc,
   * "Stock": `WHERE on_hand - reserved >= quantity`); undefined when they are not, or when the
   * offer has no stock row. The row stays locked for the transaction.
   */
  reserve(offerId: string, quantity: number, now: Date): Promise<StockLevel | undefined>;
  /** Adds the signed changes to the counters, for the reservations a step moved. */
  adjust(offerId: string, change: StockChange, now: Date): Promise<StockLevel>;
}

export interface NewStockReservation {
  readonly orderId: string;
  readonly orderLineId: string;
  readonly offerId: string;
  readonly quantity: number;
}

/** The reservations: inserted held, then moved by status, never deleted. */
export interface StockReservationsRepository {
  insert(reservation: NewStockReservation): Promise<StockReservation>;
  /** The order's rows, in offer order. */
  listForOrder(orderId: string): Promise<readonly StockReservation[]>;
  /** Moves the order's rows in `from` to `to` and answers them in offer order; none when nothing is left to move. */
  move(
    orderId: string,
    from: ReservationStatus,
    to: ReservationStatus,
    now: Date,
  ): Promise<readonly StockReservation[]>;
}

export interface NewStockReceipt {
  readonly offerId: string;
  readonly quantity: number;
  readonly unitCost: Money;
  readonly reference: string | null;
  /** YYYY-MM-DD; null for today. */
  readonly receivedOn: string | null;
  readonly onHandAfter: number;
  readonly averageCostAfter: Money;
  readonly recordedBy: string;
}

export interface StockReceiptFilter {
  readonly offerId?: string | undefined;
  readonly sellerId?: string | undefined;
  readonly productId?: string | undefined;
  /** Received on this day or later, YYYY-MM-DD. */
  readonly receivedFrom?: string | undefined;
  /** Received on this day or earlier, YYYY-MM-DD. */
  readonly receivedTo?: string | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/** The append-only receipts of own stock: rows are inserted and read, never changed. */
export interface StockReceiptsRepository {
  insert(receipt: NewStockReceipt): Promise<StockReceipt>;
  /** Newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: StockReceiptFilter): Promise<readonly StockReceipt[]>;
}

export interface SellerCopiesRepository {
  find(sellerId: string): Promise<SellerCopy | undefined>;
  findMany(sellerIds: readonly string[]): Promise<ReadonlyMap<string, SellerCopy>>;
  /** Writes the copy when its sequence number is higher than the one held (or none is held); false when it is not. */
  apply(copy: SellerCopy): Promise<boolean>;
}

/** Who may act for a seller; bound to `SellerAccess` from the Sellers module. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string, role?: 'owner'): Promise<unknown>;
}

/** What Sellers says about a seller right now; bound to `SellerDirectory`. */
export interface SellerLookup {
  find(sellerId: string): Promise<{ readonly status: string } | undefined>;
}

/** What the offers file needs to know about a product: its barcode and its name in every language. */
export interface LookupProduct {
  readonly id: string;
  readonly status: string;
  readonly deletedAt: Date | null;
  readonly barcode: string | null;
  readonly translations: readonly { readonly languageCode: string; readonly name: string }[];
}

export interface ProductLookupFilter {
  readonly includeDeleted: boolean;
  readonly status?: 'published' | undefined;
  /** Only these products. */
  readonly ids?: readonly string[] | undefined;
  /** A piece of a name in any language, or the whole barcode. */
  readonly q?: string | undefined;
  readonly limit: number;
}

/** What Catalog says about a product; bound to `CatalogProducts`, whose `get` answers 404 for an unknown id. */
export interface ProductLookup {
  get(productId: string): Promise<{ readonly status: string; readonly deletedAt: Date | null }>;
  list(filter: ProductLookupFilter): Promise<{ readonly products: readonly LookupProduct[] }>;
}

/** The languages to try, in order, when naming a product for a reader; bound to Platform's `Languages`. */
export interface LanguageOrder {
  order(requested: string): Promise<readonly string[]>;
}

/** The uploads bucket, behind a port: the offers file a seller uploaded, read back whole. */
export interface ImportFiles {
  /** Undefined when no object has the key; 422 `uploads.too_large` over `maxBytes`. */
  read(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
}

export interface RegionCheck {
  isActive(code: string): Promise<boolean>;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const OFFERS_REPOSITORY = Symbol('OffersRepository');
export const PRICE_TIERS_REPOSITORY = Symbol('PriceTiersRepository');
export const STOCK_REPOSITORY = Symbol('StockRepository');
export const SELLER_COPIES_REPOSITORY = Symbol('SellerCopiesRepository');
export const SELLER_ACCESS = Symbol('SellerAccessPort');
export const SELLER_LOOKUP = Symbol('SellerLookup');
export const PRODUCT_LOOKUP = Symbol('ProductLookup');
export const REGION_CHECK = Symbol('RegionCheck');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
export const STOCK_RECEIPTS_REPOSITORY = Symbol('StockReceiptsRepository');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const IMPORT_FILES = Symbol('ImportFiles');
export const STOCK_RESERVATIONS_REPOSITORY = Symbol('StockReservationsRepository');
