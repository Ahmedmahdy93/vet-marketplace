import { Money, type Percent } from '@vet/money';

/**
 * An order's life (architecture doc, "Core tables": the module's DOMAIN order_status). It is
 * placed by a checkout, accepted or rejected by the seller, shipped, then delivered or failed,
 * cancelled while the seller has not shipped, and closed once the claim window passes. Only the
 * module's commands move it; `lifecycle.ts` says which step each side may take.
 */
export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'rejected',
  'shipped',
  'delivered',
  'delivery_failed',
  'cancelled',
  'closed',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

/** How the buyer pays this seller's order; Payments owns what happens next. */
export const PAYMENT_METHODS = ['cod', 'instapay'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

/** Who moved an order's status: the buyer's team, the seller's team, staff, or a job. */
export const STATUS_ACTOR_KINDS = ['buyer', 'seller', 'staff', 'system'] as const;
export type StatusActorKind = (typeof STATUS_ACTOR_KINDS)[number];

export function isStatusActorKind(value: string): value is StatusActorKind {
  return (STATUS_ACTOR_KINDS as readonly string[]).includes(value);
}

/** Where a line's commission percent came from, as the Commission module names its sources; the database CHECK agrees. */
export const COMMISSION_SOURCE_KINDS = ['promo', 'agreement', 'default'] as const;
export type CommissionSourceKind = (typeof COMMISSION_SOURCE_KINDS)[number];

export function isCommissionSourceKind(value: string): value is CommissionSourceKind {
  return (COMMISSION_SOURCE_KINDS as readonly string[]).includes(value);
}

export const MAX_REASON_LENGTH = 500;

/** The delivery address as the order copied it. */
export interface ShipTo {
  /** A governorate code from Platform, such as EG-C. */
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly contactName: string;
  /** E.164. */
  readonly phone: string;
}

/** The store's registered address as the order copied it. */
export interface SellerAddress {
  /** A governorate code from Platform, such as EG-C. */
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
}

export interface Order {
  readonly id: string;
  /** The checkout number and the order's position in it, such as 1042-1. */
  readonly number: string;
  readonly checkoutId: string;
  readonly checkoutPosition: number;
  readonly organizationId: string;
  /** The buyer's name as it was when the order was placed. */
  readonly organizationName: string;
  readonly sellerId: string;
  /** The store name as it was when the order was placed. */
  readonly sellerName: string;
  /** The platform's own store ships its own orders and staff confirm its payments. */
  readonly sellerIsPlatform: boolean;
  readonly status: OrderStatus;
  readonly paymentMethod: PaymentMethod;
  readonly deliveryFee: Money;
  /** The signed difference that makes the total due whole piastres; zero while prices have two decimals. */
  readonly roundingAmount: Money;
  readonly shipTo: ShipTo;
  readonly sellerTaxNumber: string | null;
  /** The store's registered business name, which its invoice prints; null on orders placed before it was copied. */
  readonly sellerLegalName: string | null;
  readonly sellerCommercialRegisterNumber: string | null;
  /** The store's registered address, which its invoice prints; null on orders placed before it was copied. */
  readonly sellerAddress: SellerAddress | null;
  readonly buyerTaxNumber: string | null;
  /** The user who checked out. */
  readonly placedBy: string;
  readonly placedAt: Date;
  /** The optimistic lock of the status commands, and the sequence of the order's events. */
  readonly version: number;
  readonly updatedAt: Date;
}

export interface CommissionSourceRef {
  readonly kind: CommissionSourceKind;
  /** The promo period or agreement that set the percent; null for the platform default. */
  readonly id: string | null;
}

/** The product's name in one language, as the buyer saw it. */
export interface LineName {
  readonly languageCode: string;
  readonly name: string;
}

export interface OrderLine {
  readonly id: string;
  readonly orderId: string;
  readonly position: number;
  readonly offerId: string;
  /** The quote this line came from, once Quotes exists. */
  readonly quoteId: string | null;
  readonly productId: string;
  readonly categoryId: string;
  /** The barcode, when the product had one. */
  readonly itemCode: string | null;
  readonly packQuantity: number | null;
  readonly packUnit: string | null;
  readonly quantity: number;
  /** The offer's unit price when the order was placed. */
  readonly listUnitPrice: Money;
  /** The price charged per pack, after the tier. */
  readonly unitPrice: Money;
  /** The tier that set the price, or null for the list price. */
  readonly tierMinQuantity: number | null;
  readonly taxCategory: string;
  /** The VAT percent of the day; null when no rate was set yet. */
  readonly vatPercent: Percent | null;
  /** Empty until VAT is itemized (architecture doc, "Rounding"). */
  readonly vatAmount: Money | null;
  readonly commissionPercent: Percent;
  /** The commission on the line total, rounded to the piastre by Commission. */
  readonly commissionAmount: Money;
  readonly commissionSource: CommissionSourceRef;
  /** The weighted average cost of own stock when the order was placed; null for a marketplace seller. */
  readonly unitCost: Money | null;
  /** The days the offer promised to need before shipping, when the order was placed. */
  readonly leadTimeDays: number;
  /** unit_price × quantity, generated by the database. */
  readonly lineTotal: Money;
  readonly names: readonly LineName[];
}

export interface StatusChange {
  readonly id: string;
  readonly orderId: string;
  /** Null on the row that records the placing. */
  readonly fromStatus: OrderStatus | null;
  readonly toStatus: OrderStatus;
  readonly actorKind: StatusActorKind;
  /** Null when a job moved the order. */
  readonly changedBy: string | null;
  readonly reason: string | null;
  readonly createdAt: Date;
}

/** What the order_totals view derives from the lines and the order. */
export interface OrderTotals {
  readonly linesTotal: Money;
  /** The VAT itemized so far; zero at launch. */
  readonly vatTotal: Money;
  /** What the platform keeps of this order. */
  readonly commissionTotal: Money;
  readonly deliveryFee: Money;
  readonly roundingAmount: Money;
  /** lines + delivery fee + rounding: what the buyer pays, in whole piastres. */
  readonly totalDue: Money;
  readonly lineCount: number;
}

export function lineTotalOf(unitPrice: Money, quantity: number): Money {
  return unitPrice.times(BigInt(quantity));
}

/** "1042-1": the checkout's number, then the order's position among that checkout's orders. */
export function orderNumber(checkoutNumber: bigint, position: number): string {
  return `${String(checkoutNumber)}-${String(position)}`;
}

/**
 * Rounding (architecture doc, "Rounding"): the exact total is rounded once to the piastre and
 * the difference stored, so the total due is always whole piastres.
 */
export function roundTotal(exact: Money): {
  readonly totalDue: Money;
  readonly roundingAmount: Money;
} {
  const totalDue = exact.round();
  return { totalDue, roundingAmount: totalDue.minus(exact) };
}

function sum(amounts: readonly Money[]): Money {
  return amounts.reduce((total, amount) => total.plus(amount), Money.zero());
}

/** The totals as the view computes them, from lines the module holds in memory. */
export function totalsOf(
  lines: readonly Pick<OrderLine, 'lineTotal' | 'vatAmount' | 'commissionAmount'>[],
  deliveryFee: Money,
  roundingAmount: Money,
): OrderTotals {
  const linesTotal = sum(lines.map((line) => line.lineTotal));
  return {
    linesTotal,
    vatTotal: sum(lines.map((line) => line.vatAmount ?? Money.zero())),
    commissionTotal: sum(lines.map((line) => line.commissionAmount)),
    deliveryFee,
    roundingAmount,
    totalDue: linesTotal.plus(deliveryFee).plus(roundingAmount),
    lineCount: lines.length,
  };
}

/**
 * The payload of `orders.OrderPlaced`: ids, codes and amounts, and the store name read copies
 * need. Never the address, the buyer's people or the buyer's name (a consumer's organization is
 * named after a person).
 */
export function orderPlacedPayload(
  order: Order,
  lines: readonly OrderLine[],
  totals: OrderTotals,
): Record<string, unknown> {
  return {
    orderId: order.id,
    number: order.number,
    checkoutId: order.checkoutId,
    checkoutPosition: order.checkoutPosition,
    organizationId: order.organizationId,
    sellerId: order.sellerId,
    sellerName: order.sellerName,
    sellerIsPlatform: order.sellerIsPlatform,
    status: order.status,
    paymentMethod: order.paymentMethod,
    shipToRegionCode: order.shipTo.regionCode,
    placedAt: order.placedAt.toISOString(),
    linesTotal: totals.linesTotal.toJSON(),
    deliveryFee: totals.deliveryFee.toJSON(),
    roundingAmount: totals.roundingAmount.toJSON(),
    totalDue: totals.totalDue.toJSON(),
    commissionTotal: totals.commissionTotal.toJSON(),
    lines: lines.map((line) => ({
      orderLineId: line.id,
      position: line.position,
      offerId: line.offerId,
      quoteId: line.quoteId,
      productId: line.productId,
      categoryId: line.categoryId,
      quantity: line.quantity,
      listUnitPrice: line.listUnitPrice.toJSON(),
      unitPrice: line.unitPrice.toJSON(),
      tierMinQuantity: line.tierMinQuantity,
      lineTotal: line.lineTotal.toJSON(),
      taxCategory: line.taxCategory,
      vatPercent: line.vatPercent?.toJSON() ?? null,
      commissionPercent: line.commissionPercent.toJSON(),
      commissionAmount: line.commissionAmount.toJSON(),
      commissionSource: { kind: line.commissionSource.kind, id: line.commissionSource.id },
      unitCost: line.unitCost?.toJSON() ?? null,
    })),
  };
}
