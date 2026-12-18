import type { DomainErrorItem, ErrorCode, ErrorParams } from '@vet/contracts';
import { Money } from '@vet/money';

/** A cart holds at most this many lines (offers). */
export const MAX_CART_LINES = 100;
/** The most packs one line may ask for, as an offer's count. */
export const MAX_LINE_QUANTITY = 1_000_000;

export const CART_STATUSES = ['open', 'checked_out'] as const;
export type CartStatus = (typeof CART_STATUSES)[number];

export function isCartStatus(value: string): value is CartStatus {
  return (CART_STATUSES as readonly string[]).includes(value);
}

/** How the buyer pays one seller's order (spec: COD and InstaPay at launch). */
export const PAYMENT_METHODS = ['cod', 'instapay'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DELIVERY_MODES = ['courier', 'self'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

/** One person's cart in one organization; checked out once. */
export interface Cart {
  readonly id: string;
  readonly organizationId: string;
  readonly userId: string;
  /** The delivery address the buyer picked; null until they pick one. */
  readonly addressId: string | null;
  readonly status: CartStatus;
  readonly checkoutId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** One offer in the cart. */
export interface CartItem {
  readonly id: string;
  readonly cartId: string;
  readonly offerId: string;
  /** The offer's product when the line was added. */
  readonly productId: string;
  readonly sellerId: string;
  readonly quantity: number;
  /** The price of one pack the buyer last saw and confirmed for this quantity, after tiers. */
  readonly unitPrice: Money;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A problem Offers found with a line's offer, under Offers' own code. */
export interface LineProblem {
  readonly code: ErrorCode;
  readonly params?: ErrorParams;
}

/** What the cart learned about a line's offer and product right now. */
export interface LineFacts {
  /** The offer's product now: a merge in the catalog may have moved the offer to another product. */
  readonly productId: string;
  /** The price of one pack for the line's quantity now, after tiers; undefined when the offer is gone. */
  readonly currentUnitPrice: Money | undefined;
  /** The offer's own price, before tiers. */
  readonly listUnitPrice: Money | undefined;
  /** The tier that sets currentUnitPrice; null for the offer's own price. */
  readonly tierMinQuantity: number | null;
  readonly minOrderQuantity: number | null;
  /** Packs the seller has that no checkout holds. */
  readonly available: number;
  /** The average cost of own stock, copied onto the order line; null for a marketplace seller. */
  readonly unitCost: Money | null;
  /** The days the offer promises to need before shipping, copied onto the order line; null when the offer is gone. */
  readonly leadTimeDays: number | null;
  /** The product is published and not deleted. */
  readonly productOnSale: boolean;
  /** Offers' re-check: the offer cannot sell, does not deliver here, is below its minimum or short of stock. */
  readonly problems: readonly LineProblem[];
}

export interface Delivery {
  readonly mode: DeliveryMode;
  /** The seller's fee for the governorate; zero for free delivery. */
  readonly fee: Money;
}

/** A seller of the cart as Offers' copy has it. */
export interface SellerFacts {
  readonly sellerId: string;
  /** The store name; null if the store is unknown. */
  readonly name: string | null;
  /** Zero when the seller has no minimum. */
  readonly minOrderValue: Money;
  /** How the seller delivers to the address's governorate; null without an address or when it does not deliver there. */
  readonly delivery: Delivery | null;
}

export interface CartLine {
  readonly item: CartItem;
  readonly facts: LineFacts;
  /** What checkout would charge per pack: the current price, or the confirmed one when the offer is gone. */
  readonly unitPrice: Money;
  readonly lineTotal: Money;
  /** False when the line cannot be bought at all (its offer or product is no longer sold); it counts in no total. */
  readonly orderable: boolean;
}

export interface CartGroup {
  readonly seller: SellerFacts;
  readonly lines: readonly CartLine[];
  /** The orderable lines' total. */
  readonly subtotal: Money;
  /** subtotal + the delivery fee; undefined while the delivery is unknown. */
  readonly total: Money | undefined;
}

export interface CartSummary {
  /** One group per seller, in the order their first line was added. */
  readonly groups: readonly CartGroup[];
  readonly lineCount: number;
  readonly itemsTotal: Money;
  /** The groups' delivery fees; undefined while any delivery is unknown. */
  readonly deliveryTotal: Money | undefined;
  readonly total: Money | undefined;
  /** What stops a checkout, shaped like the errors of 409 `checkout.cart_out_of_date`. */
  readonly issues: readonly DomainErrorItem[];
}

export interface CartContext {
  /** False when the cart has no delivery address. */
  readonly hasAddress: boolean;
  /** True when buyer verification is on and the organization is a business not verified yet. */
  readonly verificationRequired: boolean;
  /** True when staff blocked the organization from buying. */
  readonly organizationBlocked: boolean;
}

/**
 * The cart as checkout sees it (architecture doc, "Checkout"): lines grouped by seller, the
 * totals at today's prices, and every issue that would refuse the checkout. A line whose offer or
 * product is no longer sold counts in no total; a price that changed since the buyer confirmed it
 * is an issue until they confirm again; a seller's part below its minimum order value is an issue
 * of the seller. `items` come in the order they were added.
 */
export function buildCart(
  items: readonly CartItem[],
  facts: ReadonlyMap<string, LineFacts>,
  sellers: ReadonlyMap<string, SellerFacts>,
  context: CartContext,
): CartSummary {
  const issues: DomainErrorItem[] = [];
  if (context.organizationBlocked) issues.push({ code: 'organizations.organization_blocked' });
  if (!context.hasAddress) issues.push({ code: 'checkout.address_required' });
  if (context.verificationRequired) issues.push({ code: 'checkout.buyer_not_verified' });

  const bySeller = new Map<string, CartItem[]>();
  for (const item of items) {
    const list = bySeller.get(item.sellerId) ?? [];
    list.push(item);
    bySeller.set(item.sellerId, list);
  }

  const groups: CartGroup[] = [];
  for (const [sellerId, sellerItems] of bySeller) {
    const seller = sellers.get(sellerId) ?? {
      sellerId,
      name: null,
      minOrderValue: Money.zero(),
      delivery: null,
    };
    const lines = sellerItems.map((item) => {
      const line = lineOf(item, facts.get(item.id));
      issues.push(...lineIssues(line));
      return line;
    });
    const orderable = lines.filter((line) => line.orderable);
    const subtotal = orderable.reduce((total, line) => total.plus(line.lineTotal), Money.zero());
    if (
      orderable.length > 0 &&
      !seller.minOrderValue.isZero() &&
      subtotal.lt(seller.minOrderValue)
    ) {
      issues.push({
        code: 'checkout.below_min_order_value',
        params: { minimum: seller.minOrderValue.toJSON(), subtotal: subtotal.toJSON() },
        records: { sellerId },
      });
    }
    groups.push({
      seller,
      lines,
      subtotal,
      total: seller.delivery === null ? undefined : subtotal.plus(seller.delivery.fee),
    });
  }

  const itemsTotal = groups.reduce((total, group) => total.plus(group.subtotal), Money.zero());
  const charged = groups.filter((group) => group.lines.some((line) => line.orderable));
  const deliveryTotal = charged.every((group) => group.seller.delivery !== null)
    ? charged.reduce(
        (total, group) => total.plus(group.seller.delivery?.fee ?? Money.zero()),
        Money.zero(),
      )
    : undefined;
  return {
    groups,
    lineCount: items.length,
    itemsTotal,
    deliveryTotal,
    total: deliveryTotal === undefined ? undefined : itemsTotal.plus(deliveryTotal),
    issues,
  };
}

/** A line with nothing known about its offer reads as an offer no longer sold. */
const UNKNOWN_FACTS: Omit<LineFacts, 'productId'> = {
  currentUnitPrice: undefined,
  listUnitPrice: undefined,
  tierMinQuantity: null,
  minOrderQuantity: null,
  available: 0,
  unitCost: null,
  leadTimeDays: null,
  productOnSale: false,
  problems: [{ code: 'offers.offer_unavailable' }],
};

function lineOf(item: CartItem, known: LineFacts | undefined): CartLine {
  const facts = known ?? { ...UNKNOWN_FACTS, productId: item.productId };
  const unitPrice = facts.currentUnitPrice ?? item.unitPrice;
  return {
    item,
    facts,
    unitPrice,
    lineTotal: unitPrice.times(BigInt(item.quantity)),
    orderable: !offerGone(facts) && facts.productOnSale,
  };
}

function offerGone(facts: LineFacts): boolean {
  return (
    facts.currentUnitPrice === undefined ||
    facts.problems.some((problem) => problem.code === 'offers.offer_unavailable')
  );
}

/**
 * A line's issues: the offer no longer sold hides everything else, then a product taken off the
 * catalog; otherwise Offers' problems (delivery, minimum, stock) and a price that changed.
 */
function lineIssues(line: CartLine): DomainErrorItem[] {
  const records = { lineId: line.item.id };
  if (offerGone(line.facts)) return [{ code: 'offers.offer_unavailable', records }];
  if (!line.facts.productOnSale) return [{ code: 'checkout.product_unavailable', records }];
  const issues: DomainErrorItem[] = line.facts.problems.map((problem) => ({
    code: problem.code,
    ...(problem.params === undefined ? {} : { params: problem.params }),
    records,
  }));
  if (!line.unitPrice.eq(line.item.unitPrice)) {
    issues.push({
      code: 'checkout.price_changed',
      params: { previous: line.item.unitPrice.toJSON(), current: line.unitPrice.toJSON() },
      records,
    });
  }
  return issues;
}

/** The payment method the buyer chose for one seller's order. */
export interface PaymentChoice {
  readonly sellerId: string;
  readonly method: PaymentMethod;
}

/**
 * Checkout names exactly one payment method per seller in the cart: one missing is
 * `checkout.payment_method_missing` (with the seller's id), one for a seller with nothing in the
 * cart is `checkout.seller_not_in_cart`, a second one for a seller is `validation.invalid`, and a
 * method the seller does not take (InstaPay without an address, `methods` from Payments) is
 * `checkout.payment_method_unavailable`.
 */
export function paymentIssues(
  sellerIds: readonly string[],
  payments: readonly PaymentChoice[],
  methods: ReadonlyMap<string, readonly PaymentMethod[]>,
): DomainErrorItem[] {
  const issues: DomainErrorItem[] = [];
  const seen = new Set<string>();
  payments.forEach((payment, index) => {
    const pointer = `/payments/${String(index)}/sellerId`;
    if (!sellerIds.includes(payment.sellerId)) {
      issues.push({ pointer, code: 'checkout.seller_not_in_cart' });
    } else if (seen.has(payment.sellerId)) {
      issues.push({ pointer, code: 'validation.invalid' });
    } else if (!(methods.get(payment.sellerId) ?? []).includes(payment.method)) {
      issues.push({
        pointer: `/payments/${String(index)}/method`,
        code: 'checkout.payment_method_unavailable',
        params: { method: payment.method },
        records: { sellerId: payment.sellerId },
      });
    }
    seen.add(payment.sellerId);
  });
  for (const sellerId of sellerIds) {
    if (!seen.has(sellerId)) {
      issues.push({
        pointer: '/payments',
        code: 'checkout.payment_method_missing',
        records: { sellerId },
      });
    }
  }
  return issues;
}

/** The quantity a past order's line comes back with: at least the offer's minimum, at most a line's maximum. */
export function reorderQuantity(pastQuantity: number, minOrderQuantity: number): number {
  return Math.min(Math.max(pastQuantity, minOrderQuantity), MAX_LINE_QUANTITY);
}
