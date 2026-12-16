import { MoneyAmount, PercentAmount } from '@vet/contracts';
import { z } from 'zod';
import {
  COMMISSION_SOURCE_KINDS,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  STATUS_ACTOR_KINDS,
} from '../domain/order.js';

export const OrganizationIdParam = z.uuid();
export const SellerIdParam = z.uuid();
export const OrderIdParam = z.uuid();

const moment = z.iso.datetime({ offset: true });

export const OrderListQuery = z.strictObject({
  status: z.enum(ORDER_STATUSES).optional(),
  cursor: z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const OrderTotalsResponse = z
  .strictObject({
    linesTotal: MoneyAmount,
    vatTotal: MoneyAmount.meta({
      description: 'The VAT itemized so far; zero until VAT is itemized.',
    }),
    deliveryFee: MoneyAmount,
    roundingAmount: MoneyAmount.meta({
      description: 'The signed difference that makes totalDue whole piastres.',
    }),
    totalDue: MoneyAmount.meta({
      description: 'lines + delivery fee + rounding: what the buyer pays.',
    }),
    lineCount: z.int().min(0),
    commissionTotal: MoneyAmount.optional().meta({
      description: "What the platform keeps of the order. Present for the seller's team and staff.",
    }),
  })
  .meta({ id: 'OrderTotals' });

export const OrderShipToResponse = z
  .strictObject({
    regionCode: z.string(),
    city: z.string(),
    addressLine: z.string(),
    contactName: z.string(),
    phone: z.string(),
  })
  .meta({ id: 'OrderShipTo' });

export const OrderStatusChangeResponse = z
  .strictObject({
    id: z.uuid(),
    fromStatus: z.enum(ORDER_STATUSES).nullable(),
    toStatus: z.enum(ORDER_STATUSES),
    actorKind: z.enum(STATUS_ACTOR_KINDS),
    reason: z.string().nullable(),
    createdAt: moment,
  })
  .meta({ id: 'OrderStatusChange' });

export const OrderLineResponse = z
  .strictObject({
    id: z.uuid(),
    position: z.int().min(1),
    offerId: z.uuid(),
    productId: z.uuid(),
    productName: z.string().meta({
      description:
        'The name as it was when the order was placed, in the response language or the nearest one.',
    }),
    language: z.string().meta({ description: 'The language productName is in.' }),
    itemCode: z.string().nullable().meta({ description: 'The barcode, when the product had one.' }),
    packQuantity: z.int().min(1).nullable(),
    packUnit: z.string().nullable(),
    quantity: z.int().min(1),
    listUnitPrice: MoneyAmount.meta({
      description: "The offer's unit price when the order was placed.",
    }),
    unitPrice: MoneyAmount.meta({ description: 'The price charged per pack, after the tier.' }),
    tierMinQuantity: z.int().min(2).nullable(),
    lineTotal: MoneyAmount,
    taxCategory: z.string(),
    vatPercent: PercentAmount.nullable(),
    vatAmount: MoneyAmount.nullable().meta({ description: 'Empty until VAT is itemized.' }),
    commissionPercent: PercentAmount.optional().meta({
      description: "Present for the seller's team and staff.",
    }),
    commissionAmount: MoneyAmount.optional(),
    commissionSourceKind: z.enum(COMMISSION_SOURCE_KINDS).optional(),
    commissionSourceId: z.uuid().nullable().optional(),
  })
  .meta({ id: 'OrderLine' });

const summaryFields = {
  id: z.uuid(),
  number: z
    .string()
    .meta({ description: "The checkout number and the order's position in it, such as 1042-1." }),
  status: z.enum(ORDER_STATUSES),
  paymentMethod: z.enum(PAYMENT_METHODS),
  organizationId: z.uuid(),
  organizationName: z.string(),
  sellerId: z.uuid(),
  sellerName: z.string(),
  sellerIsPlatform: z.boolean(),
  placedAt: moment,
  version: z.int().min(1),
  totals: OrderTotalsResponse,
};

export const OrderSummaryResponse = z.strictObject(summaryFields).meta({ id: 'OrderSummary' });

export const OrderSummaryPageResponse = z
  .strictObject({
    items: z.array(OrderSummaryResponse),
    nextCursor: z.uuid().nullable(),
  })
  .meta({ id: 'OrderSummaryPage' });

export const OrderResponse = z
  .strictObject({
    ...summaryFields,
    checkoutId: z.uuid(),
    shipTo: OrderShipToResponse,
    sellerTaxNumber: z.string().nullable(),
    buyerTaxNumber: z.string().nullable(),
    lines: z.array(OrderLineResponse),
    statusChanges: z.array(OrderStatusChangeResponse),
  })
  .meta({ id: 'Order' });
