import { MoneyAmount, ProblemErrorSchema } from '@vet/contracts';
import { z } from 'zod';
import {
  DELIVERY_MODES,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  PAYMENT_METHODS,
} from '../domain/cart.js';

export const OrganizationIdParam = z.uuid();
export const CartLineIdParam = z.uuid();

const quantity = z.int().min(1).max(MAX_LINE_QUANTITY);
const moment = z.iso.datetime({ offset: true });

export const AddCartItemRequest = z.strictObject({
  offerId: z.uuid(),
  quantity: quantity.meta({
    description:
      "Packs to add; they are added to the line when the offer is already in the cart. At least the offer's minimum order quantity.",
  }),
});

export const SetCartQuantityRequest = z.strictObject({ quantity });

export const SetCartAddressRequest = z.strictObject({
  addressId: z.uuid().meta({ description: "One of the organization's addresses." }),
});

export const ConfirmCartPricesRequest = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        lineId: z.uuid(),
        unitPrice: MoneyAmount.meta({
          description: 'The price of one pack the buyer saw (the current value of the issue).',
        }),
      }),
    )
    .min(1)
    .max(MAX_CART_LINES),
});

export const ReorderRequest = z.strictObject({
  orderId: z.uuid().meta({ description: 'A past order of the organization.' }),
});

export const CheckoutRequest = z.strictObject({
  addressId: z
    .uuid()
    .meta({ description: "One of the organization's addresses; the orders copy it." }),
  payments: z
    .array(
      z.strictObject({
        sellerId: z.uuid(),
        method: z.enum(PAYMENT_METHODS),
      }),
    )
    .max(MAX_CART_LINES)
    .meta({ description: 'One payment method for each seller in the cart.' }),
});

export const CartProductResponse = z
  .strictObject({
    id: z.uuid(),
    name: z.string().meta({ description: 'In the response language or the nearest one.' }),
    language: z.string().meta({ description: 'The language name and slug are in.' }),
    slug: z.string(),
    packQuantity: z.int().min(1).nullable(),
    packUnit: z.string().nullable().meta({ description: 'A pack unit code, such as ml.' }),
    imageUrl: z.string().nullable().meta({ description: 'The main picture.' }),
  })
  .meta({ id: 'CartProduct' });

export const CartLineResponse = z
  .strictObject({
    id: z.uuid(),
    offerId: z.uuid(),
    productId: z.uuid(),
    product: CartProductResponse.nullable().meta({
      description: 'Null only when the catalog no longer knows the product.',
    }),
    quantity,
    unitPrice: MoneyAmount.meta({
      description:
        'What one pack costs now for this quantity, after price tiers: what checkout charges once the price is confirmed. The confirmed price when the offer is no longer sold.',
    }),
    confirmedUnitPrice: MoneyAmount.meta({
      description:
        'The price of one pack the buyer last saw and agreed to. When it differs from unitPrice, issues hold checkout.price_changed for the line.',
    }),
    listUnitPrice: MoneyAmount.nullable().meta({
      description: "The offer's own price before tiers; null when the offer is no longer sold.",
    }),
    tierMinQuantity: z.int().min(1).nullable().meta({
      description: "The price tier that sets unitPrice; null for the offer's own price.",
    }),
    lineTotal: MoneyAmount,
    minOrderQuantity: z.int().min(1).nullable(),
    available: z.int().min(0).meta({ description: 'Packs the seller has that nobody holds.' }),
    orderable: z.boolean().meta({
      description:
        'False when the offer or the product is no longer sold: the line counts in no total and must be removed.',
    }),
  })
  .meta({ id: 'CartLine' });

export const CartDeliveryResponse = z
  .strictObject({
    mode: z.enum(DELIVERY_MODES).meta({ description: 'By courier, or by the seller itself.' }),
    fee: MoneyAmount.meta({ description: 'Zero for free delivery.' }),
  })
  .meta({ id: 'CartDelivery' });

export const CartSellerResponse = z
  .strictObject({
    id: z.uuid(),
    name: z.string().nullable(),
    minOrderValue: MoneyAmount.meta({ description: 'Zero when the seller has no minimum.' }),
  })
  .meta({ id: 'CartSeller' });

export const CartGroupResponse = z
  .strictObject({
    seller: CartSellerResponse,
    delivery: CartDeliveryResponse.nullable().meta({
      description:
        "How the seller delivers to the cart's address; null without an address or when it does not deliver there.",
    }),
    lines: z.array(CartLineResponse),
    subtotal: MoneyAmount.meta({ description: 'The orderable lines.' }),
    total: MoneyAmount.nullable().meta({
      description: 'subtotal + the delivery fee; null while the delivery is unknown.',
    }),
    paymentMethods: z.array(z.enum(PAYMENT_METHODS)).meta({
      description:
        'The methods the seller takes: cash on delivery always, InstaPay once the seller has an InstaPay address.',
    }),
  })
  .meta({ id: 'CartGroup' });

export const CartResponse = z
  .strictObject({
    id: z.uuid().nullable().meta({ description: 'Null until the cart is first used.' }),
    addressId: z.uuid().nullable().meta({
      description:
        "Where the cart delivers: the address picked for it, else the organization's default address.",
    }),
    regionCode: z.string().nullable().meta({ description: "The address's governorate." }),
    groups: z.array(CartGroupResponse).meta({
      description: 'One per seller, each becoming one order at checkout.',
    }),
    lineCount: z.int().min(0),
    itemsTotal: MoneyAmount,
    deliveryTotal: MoneyAmount.nullable(),
    total: MoneyAmount.nullable(),
    issues: z.array(ProblemErrorSchema).meta({
      description:
        'Everything that would stop a checkout, in the shape of the errors of 409 checkout.cart_out_of_date: lineId or sellerId name what each is about.',
    }),
    canCheckOut: z.boolean().meta({ description: 'Lines and no issues.' }),
    updatedAt: moment.nullable(),
  })
  .meta({ id: 'Cart' });

export const CartReorderLineResponse = z
  .strictObject({
    lineId: z.uuid(),
    offerId: z.uuid(),
    productId: z.uuid(),
    quantity,
    replacedOfferId: z.uuid().nullable().meta({
      description: "The past order's offer, when the line now comes from the product's best offer.",
    }),
  })
  .meta({ id: 'CartReorderLine' });

export const CartReorderResponse = z
  .strictObject({
    cart: CartResponse,
    added: z.array(CartReorderLineResponse),
    skipped: z.array(ProblemErrorSchema).meta({
      description:
        'Lines of the past order that did not come back, with productId and offerId: checkout.product_unavailable or checkout.cart_full.',
    }),
  })
  .meta({ id: 'CartReorder' });

export const CheckoutOrderResponse = z
  .strictObject({
    id: z.uuid(),
    number: z
      .string()
      .meta({ description: 'The checkout number and the position, such as 1042-1.' }),
    sellerId: z.uuid(),
    sellerName: z.string(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentId: z.uuid().meta({ description: "The order's payment, pending until confirmed." }),
    instapayAddress: z.string().nullable().meta({
      description:
        "Where to transfer an InstaPay order (the seller's InstaPay address, or the platform's for its own store); null for cash on delivery.",
    }),
    linesTotal: MoneyAmount,
    deliveryFee: MoneyAmount,
    totalDue: MoneyAmount,
    lineCount: z.int().min(1),
  })
  .meta({ id: 'CheckoutOrder' });

export const CheckoutResponse = z
  .strictObject({
    id: z.uuid(),
    number: z.string().meta({ description: 'The checkout number every order number starts with.' }),
    orders: z.array(CheckoutOrderResponse).meta({ description: 'One per seller.' }),
    totalDue: MoneyAmount,
  })
  .meta({ id: 'Checkout' });
