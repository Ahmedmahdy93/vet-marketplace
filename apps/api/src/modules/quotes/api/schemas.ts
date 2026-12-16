import { MoneyAmount } from '@vet/contracts';
import { z } from 'zod';
import {
  CANCEL_CAUSES,
  MAX_NOTE_LENGTH,
  MAX_QUANTITY,
  MAX_REASON_LENGTH,
  MAX_REQUEST_ITEMS,
  MAX_REQUEST_SELLERS,
  PAYMENT_METHODS,
  QUOTE_ACTIONS,
  QUOTE_STATUSES,
  REQUEST_STATUSES,
} from '../domain/quote.js';

export const OrganizationIdParam = z.uuid();
export const SellerIdParam = z.uuid();
export const RequestIdParam = z.uuid();
export const QuoteIdParam = z.uuid();

const moment = z.iso.datetime({ offset: true });

const page = {
  cursor: z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' }),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const BuyerRequestListQuery = z.strictObject({
  status: z.enum(REQUEST_STATUSES).optional(),
  ...page,
});

export const StaffRequestListQuery = z.strictObject({
  status: z.enum(REQUEST_STATUSES).optional(),
  organizationId: z.uuid().optional(),
  sellerId: z.uuid().optional().meta({ description: 'Requests that asked this store.' }),
  ...page,
});

export const SellerQuoteListQuery = z.strictObject({
  status: z.enum(QUOTE_STATUSES).optional().meta({
    description:
      'requested: waiting for the store; submitted: waiting for the buyer. A quote whose time ran out may still read as requested or submitted here for up to 15 minutes, though its body says expired.',
  }),
  ...page,
});

const quantity = z.int().min(1).max(MAX_QUANTITY);

const note = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

const reason = z.string().trim().min(1).max(MAX_REASON_LENGTH);

const version = z.int().min(1).meta({
  description: 'The version the caller read; a stale one answers 409 common.version_conflict.',
});

export const NewQuoteRequestRequest = z.strictObject({
  addressId: z.uuid().meta({
    description:
      "One of the organization's addresses: the stores price delivery to its governorate, and an order from a quote goes there.",
  }),
  items: z
    .array(z.strictObject({ productId: z.uuid(), quantity }))
    .min(1)
    .max(MAX_REQUEST_ITEMS)
    .meta({ description: 'The products and how many packs of each, each product once.' }),
  sellerIds: z.array(z.uuid()).min(1).max(MAX_REQUEST_SELLERS).meta({
    description:
      'The stores to ask, each once: each must have an offer on one of the products that delivers to the address.',
  }),
  note: note.nullable().optional().meta({
    description: 'Anything the stores should know, in any language; they read it as written.',
  }),
});

export const RequestCancelRequest = z.strictObject({
  version: version.meta({
    description:
      "The request's version as read; it grows with every step on its quotes, so a store's answer the caller has not seen answers 409.",
  }),
});

export const QuoteSubmitRequest = z.strictObject({
  version,
  validUntil: moment.meta({
    description: 'Until when the prices hold: later than now and at most 30 days ahead.',
  }),
  deliveryFee: MoneyAmount.nullable().optional().meta({
    description:
      "The delivery fee for the order, at most two decimals; the store's fee to the request's governorate when left out.",
  }),
  note: note.nullable().optional().meta({ description: 'For the buyer, in any language.' }),
  lines: z
    .array(
      z.strictObject({
        itemId: z.uuid().meta({ description: "The request's item the line prices." }),
        offerId: z.uuid().meta({
          description:
            "The store's own offer on the item's product, delivering to the request's governorate: an order from the quote holds its stock.",
        }),
        quantity: quantity.optional().meta({
          description: "Packs quoted; the item's quantity when left out.",
        }),
        unitPrice: MoneyAmount.meta({
          description:
            "The price per pack, above zero with at most two decimals, and no more than the offer's own price for that many packs.",
        }),
      }),
    )
    .min(1)
    .max(MAX_REQUEST_ITEMS)
    .meta({ description: 'One line per item the store quotes; items left out are not quoted.' }),
});

export const QuoteVersionRequest = z.strictObject({ version });

export const QuoteReasonRequest = z.strictObject({
  version,
  reason: reason.nullable().optional().meta({ description: 'Why, for the other side to read.' }),
});

export const QuoteAcceptRequest = z.strictObject({
  version,
  paymentMethod: z.enum(PAYMENT_METHODS).meta({
    description: 'How the buyer pays the order: a method the store takes.',
  }),
  closeOtherQuotes: z.boolean().default(true).meta({
    description:
      "Cancel the request's other quotes still waiting (the default). false keeps them open, to order some items from another store.",
  }),
});

const ProductNameResponse = z
  .strictObject({
    name: z.string(),
    language: z.string().meta({ description: 'The language of the name.' }),
    slug: z.string(),
    packQuantity: z.int().nullable(),
    packUnitCode: z.string().nullable(),
  })
  .meta({ id: 'QuoteProduct' });

const itemFields = {
  id: z.uuid(),
  position: z.int(),
  productId: z.uuid(),
  quantity: z.int(),
  product: ProductNameResponse.nullable().meta({
    description: "The product's name in the request's language, else the next one there is.",
  }),
};

export const QuoteRequestItemResponse = z.strictObject(itemFields).meta({ id: 'QuoteRequestItem' });

export const QuoteLineResponse = z
  .strictObject({
    itemId: z.uuid(),
    position: z.int(),
    offerId: z.uuid(),
    productId: z.uuid(),
    quantity: z.int(),
    unitPrice: MoneyAmount.meta({ description: 'The quoted price per pack.' }),
    listUnitPrice: MoneyAmount.meta({
      description: "The offer's own price for that many packs when quoted.",
    }),
    lineTotal: MoneyAmount,
  })
  .meta({ id: 'QuoteLine' });

const quoteFields = {
  id: z.uuid(),
  requestId: z.uuid(),
  sellerId: z.uuid(),
  sellerName: z.string().meta({ description: "The store's name when the buyer asked." }),
  status: z.enum(QUOTE_STATUSES).meta({
    description:
      'requested until the store answers; submitted with prices (or declined); then withdrawn by the store, accepted or rejected by the buyer, expired when its time ran out, or cancelled with the request or when another quote was accepted.',
  }),
  revision: z.int().meta({ description: 'How many times the store answered; 0 until it does.' }),
  validUntil: moment.nullable(),
  deliveryFee: MoneyAmount.nullable(),
  note: z.string().nullable().meta({ description: "The store's note, as written." }),
  noteLanguage: z.string().nullable(),
  submittedAt: moment.nullable(),
  closedAt: moment.nullable(),
  reason: z.string().nullable().meta({
    description: "The store's words for declining, or the buyer's for rejecting.",
  }),
  cancelledBecause: z.enum(CANCEL_CAUSES).nullable(),
  orderId: z.uuid().nullable().meta({ description: 'The order an accepted quote became.' }),
  lines: z.array(QuoteLineResponse).meta({ description: "The current revision's lines." }),
  totals: z
    .strictObject({ linesTotal: MoneyAmount, deliveryFee: MoneyAmount, total: MoneyAmount })
    .nullable()
    .meta({ description: 'What an order from the quote costs as quoted; null until answered.' }),
  nextActions: z.array(z.enum(QUOTE_ACTIONS)).meta({ description: 'What the reader may do now.' }),
  paymentMethods: z.array(z.enum(PAYMENT_METHODS)).meta({
    description:
      'How the reader may pay if accepting: the methods the store takes now (cod always, instapay once it has an address). Empty unless nextActions has accept.',
  }),
  version: z.int(),
  createdAt: moment,
  updatedAt: moment,
};

export const QuoteResponse = z.strictObject(quoteFields).meta({ id: 'Quote' });

const requestFields = {
  id: z.uuid(),
  number: z.string().meta({ description: 'The number people say, from 1001.' }),
  organizationId: z.uuid(),
  organizationName: z.string(),
  regionCode: z.string().meta({ description: "The address's governorate." }),
  note: z.string().nullable(),
  noteLanguage: z.string().nullable(),
  status: z.enum(REQUEST_STATUSES).meta({
    description: 'open while a quote waits for the store or the buyer.',
  }),
  answerBy: moment.meta({ description: "When the stores' time to answer ends." }),
  closedAt: moment.nullable(),
  createdAt: moment,
};

export const QuoteRequestResponse = z
  .strictObject({
    ...requestFields,
    addressId: z.uuid(),
    items: z.array(QuoteRequestItemResponse),
    quotes: z.array(QuoteResponse).meta({ description: 'One per store asked.' }),
    canCancel: z.boolean(),
    version: z.int(),
    updatedAt: moment,
  })
  .meta({ id: 'QuoteRequest' });

export const QuoteRequestPageResponse = z
  .strictObject({ items: z.array(QuoteRequestResponse), nextCursor: z.uuid().nullable() })
  .meta({ id: 'QuoteRequestPage' });

/** What a store reads of the request: no address and no other store. */
const SellerRequestResponse = z.strictObject(requestFields).meta({ id: 'QuoteRequestForSeller' });

export const SellerQuoteResponse = z
  .strictObject({
    ...quoteFields,
    request: SellerRequestResponse,
    items: z.array(QuoteRequestItemResponse),
  })
  .meta({ id: 'SellerQuote' });

export const SellerQuotePageResponse = z
  .strictObject({ items: z.array(SellerQuoteResponse), nextCursor: z.uuid().nullable() })
  .meta({ id: 'SellerQuotePage' });

export const SellerQuoteDetailResponse = z
  .strictObject({
    ...quoteFields,
    request: SellerRequestResponse,
    items: z.array(
      z
        .strictObject({
          ...itemFields,
          offer: z
            .strictObject({
              offerId: z.uuid(),
              unitPrice: MoneyAmount.meta({
                description:
                  "The offer's price per pack for the item's packs after tiers: the most the store may quote.",
              }),
              listUnitPrice: MoneyAmount.meta({ description: "The offer's base price per pack." }),
              tierMinQuantity: z.int().nullable(),
              available: z.int().meta({ description: 'Packs on hand that no order holds.' }),
              minOrderQuantity: z.int(),
            })
            .nullable()
            .meta({
              description:
                "The store's offer that can price the item; null when it has none delivering to the governorate.",
            }),
        })
        .meta({ id: 'SellerQuoteItem' }),
    ),
    defaultDeliveryFee: MoneyAmount.nullable().meta({
      description: "The store's fee to the request's governorate, used when a quote names none.",
    }),
  })
  .meta({ id: 'SellerQuoteDetail' });

export const AcceptedQuoteResponse = z
  .strictObject({
    quoteId: z.uuid(),
    requestId: z.uuid(),
    orderId: z.uuid(),
    orderNumber: z.string(),
    sellerId: z.uuid(),
    sellerName: z.string(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentId: z.uuid(),
    instapayAddress: z.string().nullable().meta({
      description: 'Where to transfer an InstaPay order; null for cash on delivery.',
    }),
    linesTotal: MoneyAmount,
    deliveryFee: MoneyAmount,
    totalDue: MoneyAmount,
    lineCount: z.int(),
  })
  .meta({ id: 'AcceptedQuote' });
