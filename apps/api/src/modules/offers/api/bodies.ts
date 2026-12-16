import type { z } from 'zod';
import type { BestOffer, PublicOffer } from '../application/offer-catalog.js';
import type { OfferState } from '../application/offer-events.js';
import { availableQuantity, type PriceTier, sellableRegions } from '../domain/offer.js';
import type { StockReceipt } from '../domain/stock-receipt.js';
import type {
  BestOfferResponse,
  OfferResponse,
  PriceTierResponse,
  SellerOfferResponse,
  StockReceiptResponse,
} from './schemas.js';

function tierBody(tier: PriceTier): z.infer<typeof PriceTierResponse> {
  return { minQuantity: tier.minQuantity, unitPrice: tier.unitPrice.toJSON() };
}

/** An offer as its seller and staff see it. */
export function sellerOfferBody(state: OfferState): z.infer<typeof SellerOfferResponse> {
  const { offer, stock, seller } = state;
  return {
    id: offer.id,
    productId: offer.productId,
    sellerId: offer.sellerId,
    status: offer.status,
    unitPrice: offer.unitPrice.toJSON(),
    priceTiers: state.tiers.map(tierBody),
    minOrderQuantity: offer.minOrderQuantity,
    leadTimeDays: offer.leadTimeDays,
    expiryFrom: offer.expiryFrom,
    expiryTo: offer.expiryTo,
    note: offer.note,
    noteLanguage: offer.noteLanguage,
    stock: {
      onHand: stock.onHand,
      reserved: stock.reserved,
      available: availableQuantity(stock),
      lowStockThreshold: stock.lowStockThreshold,
      averageCost: stock.averageCost?.toJSON() ?? null,
    },
    sellerStatus: seller?.status ?? null,
    regionCodes: [...sellableRegions(offer, seller)],
    version: offer.version,
    createdAt: offer.createdAt.toISOString(),
    updatedAt: offer.updatedAt.toISOString(),
  };
}

/** An offer as buyers see it. */
export function offerBody(entry: PublicOffer): z.infer<typeof OfferResponse> {
  const { offer, seller } = entry;
  return {
    id: offer.id,
    productId: offer.productId,
    seller: {
      id: seller.sellerId,
      name: seller.name,
      isPlatform: seller.isPlatform,
      minOrderValue: seller.minOrderValue.toJSON(),
    },
    unitPrice: offer.unitPrice.toJSON(),
    priceTiers: entry.tiers.map(tierBody),
    minOrderQuantity: offer.minOrderQuantity,
    leadTimeDays: offer.leadTimeDays,
    expiryFrom: offer.expiryFrom,
    expiryTo: offer.expiryTo,
    note: offer.note,
    noteLanguage: offer.noteLanguage,
    inStock: entry.inStock,
    delivery: entry.zone === null ? null : { mode: entry.zone.mode, fee: entry.zone.fee.toJSON() },
  };
}

export function bestOfferBody(entry: BestOffer): z.infer<typeof BestOfferResponse> {
  const best = entry.best;
  return {
    productId: entry.productId,
    offerCount: entry.offerCount,
    best:
      best === undefined
        ? null
        : {
            offerId: best.offer.id,
            sellerId: best.seller.sellerId,
            sellerName: best.seller.name,
            unitPrice: best.offer.unitPrice.toJSON(),
            inStock: best.inStock,
          },
  };
}

export function stockReceiptBody(receipt: StockReceipt): z.infer<typeof StockReceiptResponse> {
  return {
    id: receipt.id,
    offerId: receipt.offerId,
    quantity: receipt.quantity,
    unitCost: receipt.unitCost.toJSON(),
    reference: receipt.reference,
    receivedOn: receipt.receivedOn,
    onHandAfter: receipt.onHandAfter,
    averageCostAfter: receipt.averageCostAfter.toJSON(),
    recordedBy: receipt.recordedBy,
    createdAt: receipt.createdAt.toISOString(),
  };
}
