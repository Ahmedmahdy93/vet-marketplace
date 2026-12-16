import { MoneyAmount, PercentAmount } from '@vet/contracts';
import { z } from 'zod';
import {
  MANUAL_STATUSES,
  MAX_COURIER_NAME_LENGTH,
  OVERDUE_KINDS,
  TARGET_STATUSES,
  TRACKING_NUMBER_PATTERN,
} from '../domain/lifecycle.js';
import {
  COMMISSION_SOURCE_KINDS,
  MAX_REASON_LENGTH,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  STATUS_ACTOR_KINDS,
} from '../domain/order.js';

export const OrganizationIdParam = z.uuid();
export const SellerIdParam = z.uuid();
export const OrderIdParam = z.uuid();

const moment = z.iso.datetime({ offset: true });

const listFields = {
  status: z.enum(ORDER_STATUSES).optional(),
  cursor: z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

const overdueFilter = z
  .enum([...OVERDUE_KINDS, 'any'])
  .optional()
  .meta({
    description:
      'Late orders only: waiting for the seller too long (not_accepted), accepted and past the lead time (not_shipped), or either (any).',
  });

export const OrderListQuery = z.strictObject(listFields);

export const SellerOrderListQuery = z.strictObject({ ...listFields, overdue: overdueFilter });

export const StaffOrderListQuery = z.strictObject({
  ...listFields,
  overdue: overdueFilter,
  sellerId: z.uuid().optional(),
  organizationId: z.uuid().optional(),
  placedFrom: z.iso.date().optional().meta({ description: 'A Cairo calendar day, included.' }),
  placedTo: z.iso.date().optional().meta({ description: 'A Cairo calendar day, included.' }),
  number: z
    .string()
    .regex(/^[0-9]{1,18}(-[0-9]{1,4})?$/)
    .optional()
    .meta({
      description:
        'An order number such as 1042-1, or a checkout number such as 1042 for every order of the checkout.',
    }),
});

const version = z.int().min(1).meta({
  description: 'The version of the order the caller read; a stale one answers 409.',
});
const reason = z.string().trim().min(1).max(MAX_REASON_LENGTH);
const courierName = z.string().trim().min(1).max(MAX_COURIER_NAME_LENGTH).meta({
  description: 'The courier company, such as Bosta; leave it out when the seller delivers itself.',
});
const trackingNumber = z.string().trim().regex(TRACKING_NUMBER_PATTERN).meta({
  description: "The courier's tracking number, up to 100 visible characters.",
});

export const OrderVersionRequest = z.strictObject({ version });

export const OrderReasonRequest = z.strictObject({
  version,
  reason: reason.meta({
    description: 'Why, in a few words; the other side of the order reads it.',
  }),
});

export const BuyerCancelOrderRequest = z.strictObject({
  version,
  reason: reason
    .optional()
    .meta({ description: 'Why, if the buyer wants to say; the seller reads it.' }),
});

export const ShipOrderRequest = z.strictObject({
  version,
  courierName: courierName.optional(),
  trackingNumber: trackingNumber.optional(),
});

export const StaffOrderStatusRequest = z.strictObject({
  version,
  status: z.enum(MANUAL_STATUSES).meta({ description: 'The status to move the order to.' }),
  reason: reason.meta({
    description: 'Why staff took the step; kept in the history and the audit log.',
  }),
  courierName: courierName.optional().meta({ description: 'Shipping only.' }),
  trackingNumber: trackingNumber.optional().meta({ description: 'Shipping only.' }),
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
    changedBy: z.uuid().nullable().optional().meta({
      description:
        'Staff only: the person who took the step (names from GET /v1/admin/users); null for the system.',
    }),
    reason: z.string().nullable(),
    createdAt: moment,
  })
  .meta({ id: 'OrderStatusChange' });

export const OrderShipmentResponse = z
  .strictObject({
    courierName: z.string().nullable(),
    trackingNumber: z.string().nullable(),
    shippedAt: moment,
  })
  .meta({ id: 'OrderShipment' });

export const OrderOverdueResponse = z
  .strictObject({
    kind: z.enum(OVERDUE_KINDS).meta({
      description:
        'not_accepted: the seller has not answered within the hours the settings allow; not_shipped: accepted and the lead time has passed.',
    }),
    dueAt: moment.meta({ description: 'When the step was due.' }),
    raisedAt: moment,
  })
  .meta({ id: 'OrderOverdue' });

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
  overdue: OrderOverdueResponse.nullable().optional().meta({
    description:
      "Present for the seller's team and staff: the late flag of the status the order is in, or null.",
  }),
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
    shipment: OrderShipmentResponse.nullable().meta({
      description: 'The courier and tracking number, once the order shipped.',
    }),
    awaitingPayment: z.boolean().meta({
      description:
        "True while an InstaPay order waits for its payment's confirmation (the order's payment route has it); it cannot ship until then.",
    }),
    nextStatuses: z.array(z.enum(TARGET_STATUSES)).meta({
      description: 'The steps the reader may take now, which the order screens offer as buttons.',
    }),
  })
  .meta({ id: 'Order' });
