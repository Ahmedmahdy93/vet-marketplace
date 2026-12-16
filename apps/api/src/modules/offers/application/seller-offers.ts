import { DomainError } from '@vet/contracts';
import { type Language, languageOfText } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  checkExpiry,
  isLowStock,
  nextStatus,
  type Offer,
  type OfferCommand,
  type PriceTier,
  type PriceTierInput,
  priceOf,
  priceTiersOf,
} from '../domain/offer.js';
import { type OfferEvents, type OfferState } from './offer-events.js';
import type {
  OfferChanges,
  OfferFilter,
  OffersRepository,
  PriceTiersRepository,
  ProductLookup,
  SellerCopiesRepository,
  SellerLookup,
  StockRepository,
} from './ports.js';

export interface PriceTierRequest {
  readonly minQuantity: number;
  readonly unitPrice: string;
}

export interface CreateOfferInput {
  readonly productId: string;
  readonly unitPrice: string;
  readonly priceTiers: readonly PriceTierRequest[];
  readonly minOrderQuantity: number;
  readonly leadTimeDays: number;
  readonly expiryFrom: string | null;
  readonly expiryTo: string | null;
  readonly note: string | null;
  readonly onHand: number;
  readonly lowStockThreshold: number;
}

export interface UpdateOfferInput {
  readonly unitPrice?: string | undefined;
  readonly priceTiers?: readonly PriceTierRequest[] | undefined;
  readonly minOrderQuantity?: number | undefined;
  readonly leadTimeDays?: number | undefined;
  readonly expiryFrom?: string | null | undefined;
  readonly expiryTo?: string | null | undefined;
  readonly note?: string | null | undefined;
  readonly lowStockThreshold?: number | undefined;
  readonly version: number;
}

export interface SetStockInput {
  /** The count on the shelf now. */
  readonly onHand: number;
  /** The count the seller saw; the write happens only while it still holds. */
  readonly seen: number;
}

export interface OfferPage {
  readonly offers: readonly OfferState[];
  readonly nextCursor: string | null;
}

/** The tiers of a request as the domain checks them, each price validated with a pointer to its field. */
function tiersOf(requests: readonly PriceTierRequest[]): readonly PriceTierInput[] {
  return requests.map((tier, index) => ({
    minQuantity: tier.minQuantity,
    unitPrice: priceOf(tier.unitPrice, 'tierPrice', `/priceTiers/${String(index)}/unitPrice`),
  }));
}

function noteOf(
  raw: string | null | undefined,
): { readonly text: string; readonly language: Language } | null | undefined {
  if (raw === undefined) return undefined;
  const text = raw?.trim() ?? '';
  return text === '' ? null : { text, language: languageOfText(text) };
}

/**
 * A seller's offers (architecture doc, "Core tables" and "Stock"): one live offer per product,
 * with its price breaks, minimum quantity, lead time, the expiry window of the stock and a note;
 * paused hides it, withdrawn ends it. Only an active seller lists offers, and only on published
 * products. Every change publishes `offers.OfferChanged`; a stock count is compare-and-set and
 * never checks the version, so a price edit and a count never conflict.
 */
export class SellerOffers {
  constructor(
    private readonly offers: OffersRepository,
    private readonly tiers: PriceTiersRepository,
    private readonly stock: StockRepository,
    private readonly copies: SellerCopiesRepository,
    private readonly sellers: SellerLookup,
    private readonly products: ProductLookup,
    private readonly uow: UnitOfWork,
    private readonly events: OfferEvents,
  ) {}

  async list(filter: OfferFilter): Promise<OfferPage> {
    const rows = await this.offers.list(filter);
    const page = rows.slice(0, filter.limit);
    const states = await this.states(page);
    return {
      offers: states,
      nextCursor: rows.length > filter.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** The offer, as long as it belongs to `sellerId` (null for staff, who see every seller's); 404 otherwise, as if it did not exist. */
  async get(sellerId: string | null, offerId: string): Promise<OfferState> {
    const offer = await this.offers.find(offerId);
    if (offer === undefined || (sellerId !== null && offer.sellerId !== sellerId)) {
      throw new DomainError('common.not_found');
    }
    return this.events.state(offer);
  }

  async create(sellerId: string, input: CreateOfferInput): Promise<OfferState> {
    await this.requireActiveSeller(sellerId);
    await this.requirePublishedProduct(input.productId);
    const unitPrice = priceOf(input.unitPrice, 'unitPrice', '/unitPrice');
    const tiers = priceTiersOf(unitPrice, tiersOf(input.priceTiers));
    checkExpiry(input.expiryFrom, input.expiryTo);
    const note = noteOf(input.note) ?? null;
    return this.uow.run(async () => {
      if ((await this.offers.findLive(sellerId, input.productId)) !== undefined) {
        throw new DomainError('offers.offer_already_exists');
      }
      const offer = await this.offers.insert({
        productId: input.productId,
        sellerId,
        unitPrice,
        minOrderQuantity: input.minOrderQuantity,
        leadTimeDays: input.leadTimeDays,
        expiryFrom: input.expiryFrom,
        expiryTo: input.expiryTo,
        note: note?.text ?? null,
        noteLanguage: note?.language ?? null,
      });
      await this.tiers.replace(offer.id, tiers);
      const stock = await this.stock.insert(offer.id, input.onHand, input.lowStockThreshold);
      return this.events.changed(offer, { tiers, stock });
    });
  }

  async update(
    sellerId: string,
    offerId: string,
    input: UpdateOfferInput,
    now: Date = new Date(),
  ): Promise<OfferState> {
    const current = await this.get(sellerId, offerId);
    if (current.offer.status === 'withdrawn') throw new DomainError('offers.offer_withdrawn');
    const unitPrice =
      input.unitPrice === undefined
        ? current.offer.unitPrice
        : priceOf(input.unitPrice, 'unitPrice', '/unitPrice');
    const tiers: readonly PriceTier[] | undefined =
      input.priceTiers === undefined
        ? input.unitPrice === undefined
          ? undefined
          : priceTiersOf(unitPrice, current.tiers)
        : priceTiersOf(unitPrice, tiersOf(input.priceTiers));
    checkExpiry(
      input.expiryFrom === undefined ? current.offer.expiryFrom : input.expiryFrom,
      input.expiryTo === undefined ? current.offer.expiryTo : input.expiryTo,
    );
    const changes: OfferChanges = {
      unitPrice: input.unitPrice === undefined ? undefined : unitPrice,
      minOrderQuantity: input.minOrderQuantity,
      leadTimeDays: input.leadTimeDays,
      expiryFrom: input.expiryFrom,
      expiryTo: input.expiryTo,
      note: noteOf(input.note),
    };
    return this.uow.run(async () => {
      const offer = await this.offers.update(offerId, changes, input.version, now);
      if (offer === undefined) throw new DomainError('common.version_conflict');
      if (tiers !== undefined) await this.tiers.replace(offer.id, tiers);
      const stock =
        input.lowStockThreshold === undefined
          ? undefined
          : await this.stock.setThreshold(offer.id, input.lowStockThreshold, now);
      return this.events.changed(offer, {
        ...(tiers === undefined ? {} : { tiers }),
        ...(stock === undefined ? {} : { stock }),
      });
    });
  }

  /** pause, resume or withdraw; 409 `offers.invalid_status_change` when the command does not apply. */
  async command(
    sellerId: string,
    offerId: string,
    command: OfferCommand,
    version: number,
    now: Date = new Date(),
  ): Promise<OfferState> {
    return this.uow.run(async () => {
      const current = await this.get(sellerId, offerId);
      const to = nextStatus(current.offer.status, command);
      if (to === undefined) {
        throw new DomainError('offers.invalid_status_change', {
          command,
          status: current.offer.status,
        });
      }
      const offer = await this.offers.setStatus(offerId, [current.offer.status], to, version, now);
      if (offer === undefined) throw new DomainError('common.version_conflict');
      return this.events.changed(offer, {
        tiers: current.tiers,
        stock: current.stock,
        seller: current.seller,
      });
    });
  }

  /**
   * The seller's count of the shelf (architecture doc, "Stock"): written only while the count
   * still is what the seller saw (409 `offers.stock_changed` with the current count otherwise)
   * and never below what buyers hold (422 `offers.stock_below_reserved`). Publishes
   * `OfferChanged` when the count moved and `StockLow` when it crossed the threshold.
   */
  async setStock(
    sellerId: string,
    offerId: string,
    input: SetStockInput,
    now: Date = new Date(),
  ): Promise<OfferState> {
    return this.uow.run(async () => {
      const offer = await this.offers.find(offerId);
      if (offer?.sellerId !== sellerId) throw new DomainError('common.not_found');
      if (offer.status === 'withdrawn') throw new DomainError('offers.offer_withdrawn');
      const before = await this.stock.lock(offerId);
      if (before === undefined) throw new DomainError('common.not_found');
      if (before.onHand !== input.seen) {
        throw new DomainError('offers.stock_changed', { onHand: before.onHand });
      }
      if (input.onHand < before.reserved) {
        throw new DomainError('offers.stock_below_reserved', { reserved: before.reserved });
      }
      if (input.onHand === before.onHand) return this.events.state(offer, { stock: before });
      const stock = await this.stock.setOnHand(offerId, input.onHand, now);
      const state = await this.events.changed(offer, { stock });
      if (isLowStock(stock) && !isLowStock(before)) await this.events.stockLow(offer, stock);
      return state;
    });
  }

  private async requireActiveSeller(sellerId: string): Promise<void> {
    const seller = await this.sellers.find(sellerId);
    if (seller === undefined) throw new DomainError('common.not_found');
    if (seller.status !== 'active') {
      throw new DomainError('offers.seller_not_active', { status: seller.status });
    }
  }

  private async requirePublishedProduct(productId: string): Promise<void> {
    let product: { readonly status: string; readonly deletedAt: Date | null };
    try {
      product = await this.products.get(productId);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'common.not_found') {
        throw notAvailable();
      }
      throw error;
    }
    if (product.status !== 'published' || product.deletedAt !== null) throw notAvailable();
  }

  /** The states of a page of offers in three reads, whatever their sellers. */
  async states(offers: readonly Offer[]): Promise<readonly OfferState[]> {
    if (offers.length === 0) return [];
    const ids = offers.map((offer) => offer.id);
    const [tiers, stock, sellers] = await Promise.all([
      this.tiers.listForOffers(ids),
      this.stock.findForOffers(ids),
      this.copies.findMany([...new Set(offers.map((offer) => offer.sellerId))]),
    ]);
    return offers.map((offer) => {
      const level = stock.get(offer.id);
      if (level === undefined) throw new Error(`Offer ${offer.id} has no stock row`);
      return {
        offer,
        tiers: tiers.get(offer.id) ?? [],
        stock: level,
        seller: sellers.get(offer.sellerId),
      };
    });
  }
}

function notAvailable(): DomainError {
  return new DomainError('offers.product_not_available', undefined, [
    { pointer: '/productId', code: 'offers.product_not_available' },
  ]);
}
