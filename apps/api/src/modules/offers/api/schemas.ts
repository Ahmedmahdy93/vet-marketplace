import { MoneyAmount } from '@vet/contracts';
import { LANGUAGES } from '@vet/i18n';
import { z } from 'zod';
import { MAX_BEST_OFFER_PRODUCTS } from '../application/offer-catalog.js';
import {
  MAX_LEAD_TIME_DAYS,
  MAX_PRICE_TIERS,
  MAX_QUANTITY,
  OFFER_STATUSES,
} from '../domain/offer.js';
import { SELLER_COPY_STATUSES, ZONE_MODES } from '../domain/seller-copy.js';

export const SellerIdParam = z.uuid();
export const OfferIdParam = z.uuid();

const regionCode = z
  .string()
  .regex(/^EG-[A-Z]{1,3}$/)
  .meta({ description: 'A governorate code from GET /v1/regions.' });
const quantity = z.number().int().min(1).max(MAX_QUANTITY);
const count = z.number().int().min(0).max(MAX_QUANTITY);
const version = z
  .number()
  .int()
  .min(1)
  .meta({ description: 'The version you read; 409 when it changed since.' });
const expiryDate = z.iso.date().nullable();
const note = z.string().trim().min(1).max(500).nullable().meta({
  description:
    'A note to buyers about this offer, in whichever language it is written; shown as written.',
});

export const PriceTierInput = z
  .strictObject({
    minQuantity: z
      .number()
      .int()
      .min(2)
      .max(MAX_QUANTITY)
      .meta({ description: 'From this many packs the unit price below applies.' }),
    unitPrice: MoneyAmount,
  })
  .meta({ id: 'PriceTierInput' });

const priceTiers = z.array(PriceTierInput).max(MAX_PRICE_TIERS).meta({
  description:
    'Quantity price breaks; each must cost less per unit than the offer price and than every smaller tier. Replaces the whole list.',
});

export const CreateOfferRequest = z.strictObject({
  productId: z.uuid().meta({ description: 'A published catalog product.' }),
  unitPrice: MoneyAmount.meta({
    description:
      'The price per pack for the minimum quantity, in pounds with at most two decimals.',
  }),
  priceTiers: priceTiers.default([]),
  minOrderQuantity: quantity
    .default(1)
    .meta({ description: 'The fewest packs a buyer may order.' }),
  leadTimeDays: z
    .number()
    .int()
    .min(0)
    .max(MAX_LEAD_TIME_DAYS)
    .default(0)
    .meta({ description: 'Days from the order to the shipment.' }),
  expiryFrom: expiryDate
    .default(null)
    .meta({ description: 'The earliest expiry date of the stock on offer, YYYY-MM-DD.' }),
  expiryTo: expiryDate
    .default(null)
    .meta({ description: 'The latest expiry date of the stock on offer, YYYY-MM-DD.' }),
  note: note.default(null),
  onHand: count.default(0).meta({ description: 'Packs on the shelf now.' }),
  lowStockThreshold: count
    .default(0)
    .meta({ description: 'Warn when the available quantity falls to this or below.' }),
});

export const UpdateOfferRequest = z.strictObject({
  unitPrice: MoneyAmount.optional(),
  priceTiers: priceTiers.optional(),
  minOrderQuantity: quantity.optional(),
  leadTimeDays: z.number().int().min(0).max(MAX_LEAD_TIME_DAYS).optional(),
  expiryFrom: expiryDate.optional(),
  expiryTo: expiryDate.optional(),
  note: note.optional(),
  lowStockThreshold: count.optional(),
  version,
});

export const OfferCommandRequest = z.strictObject({ version });

export const SetStockRequest = z.strictObject({
  onHand: count.meta({ description: 'Packs on the shelf now.' }),
  seen: count.meta({
    description:
      'The count you read before counting; the write happens only while it still holds (409 offers.stock_changed with the current count otherwise).',
  }),
});

export const SellerOfferListQuery = z.strictObject({
  status: z.enum(OFFER_STATUSES).optional(),
  productId: z.uuid().optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const AdminOfferListQuery = SellerOfferListQuery.extend({
  sellerId: z.uuid().optional(),
});

export const OfferListQuery = z.strictObject({
  productId: z.uuid(),
  regionCode: regionCode.optional().meta({
    description:
      "The buyer's governorate: only offers whose seller delivers there, with the delivery mode and fee. Left out, every active seller's offers, with no delivery shown.",
  }),
});

export const BestOffersQuery = z.strictObject({
  productIds: z
    .string()
    .regex(/^[0-9a-f-]{36}(,[0-9a-f-]{36})*$/i)
    .refine((value) => value.split(',').length <= MAX_BEST_OFFER_PRODUCTS, {
      error: `at most ${String(MAX_BEST_OFFER_PRODUCTS)} products`,
    })
    .meta({
      description: `Product ids, comma separated, at most ${String(MAX_BEST_OFFER_PRODUCTS)}.`,
    }),
  regionCode: regionCode.optional(),
});

export const PriceTierResponse = z
  .object({ minQuantity: z.number().int(), unitPrice: MoneyAmount })
  .meta({ id: 'PriceTier' });

export const StockLevelResponse = z
  .object({
    onHand: z.number().int().meta({ description: 'Packs on the shelf.' }),
    reserved: z.number().int().meta({ description: 'Packs checkouts hold.' }),
    available: z
      .number()
      .int()
      .meta({ description: 'onHand minus reserved: what buyers can order.' }),
    lowStockThreshold: z.number().int(),
    averageCost: MoneyAmount.nullable().meta({
      description: 'The weighted cost of own stock; null for marketplace sellers.',
    }),
  })
  .meta({ id: 'StockLevel' });

export const SellerOfferResponse = z
  .object({
    id: z.uuid(),
    productId: z.uuid(),
    sellerId: z.uuid(),
    status: z.enum(OFFER_STATUSES),
    unitPrice: MoneyAmount,
    priceTiers: z.array(PriceTierResponse),
    minOrderQuantity: z.number().int(),
    leadTimeDays: z.number().int(),
    expiryFrom: z.string().nullable(),
    expiryTo: z.string().nullable(),
    note: z.string().nullable(),
    noteLanguage: z.enum(LANGUAGES).nullable(),
    stock: StockLevelResponse,
    sellerStatus: z.enum(SELLER_COPY_STATUSES).nullable().meta({
      description:
        "The seller's status as this module last heard it; null before the first seller event arrived.",
    }),
    regionCodes: z.array(regionCode).meta({
      description:
        'The governorates where buyers see the offer right now: none while the offer is paused or the seller is not active.',
    }),
    version: z.number().int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({
    id: 'SellerOffer',
    description: 'An offer as its seller and staff see it, stock included.',
  });

export const SellerOfferPageResponse = z.object({
  offers: z.array(SellerOfferResponse),
  nextCursor: z.string().nullable().meta({ description: 'Pass as cursor for the next page.' }),
});

export const OfferSellerResponse = z.object({
  id: z.uuid(),
  name: z.string().meta({ description: 'The store name.' }),
  isPlatform: z.boolean(),
  minOrderValue: MoneyAmount.meta({
    description: "The seller's minimum order value; an order with this seller must reach it.",
  }),
});

export const OfferDeliveryResponse = z.object({
  mode: z.enum(ZONE_MODES),
  fee: MoneyAmount,
});

export const OfferResponse = z
  .object({
    id: z.uuid(),
    productId: z.uuid(),
    seller: OfferSellerResponse,
    unitPrice: MoneyAmount,
    priceTiers: z.array(PriceTierResponse),
    minOrderQuantity: z.number().int(),
    leadTimeDays: z.number().int(),
    expiryFrom: z.string().nullable(),
    expiryTo: z.string().nullable(),
    note: z.string().nullable(),
    noteLanguage: z.enum(LANGUAGES).nullable(),
    inStock: z.boolean(),
    delivery: OfferDeliveryResponse.nullable().meta({
      description:
        'How the seller delivers to the requested governorate; null when none was requested.',
    }),
  })
  .meta({
    id: 'Offer',
    description:
      'An offer as buyers see it: only offers of active sellers that deliver to the requested governorate, ranked in stock first, then lowest price, then seller rating.',
  });

export const OfferListResponse = z.object({ offers: z.array(OfferResponse) });

export const BestOfferResponse = z
  .object({
    productId: z.uuid(),
    offerCount: z.number().int().meta({ description: 'How many offers pass for the product.' }),
    best: z
      .object({
        offerId: z.uuid(),
        sellerId: z.uuid(),
        sellerName: z.string(),
        unitPrice: MoneyAmount,
        inStock: z.boolean(),
      })
      .nullable()
      .meta({ description: 'The top-ranked offer, or null when none passes.' }),
  })
  .meta({ id: 'BestOffer' });

export const BestOfferListResponse = z.object({ products: z.array(BestOfferResponse) });
