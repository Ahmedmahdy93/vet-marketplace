import type { Language } from '@vet/i18n';
import type { Money, Percent } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type { CommissionRate } from '../../commission/index.js';
import type { TaxCategory } from '../../platform/index.js';
import type {
  OverdueFlag,
  OverdueKind,
  Shipment,
  ShipmentDetails,
  TargetStatus,
} from '../domain/lifecycle.js';
import type {
  CommissionSourceRef,
  LineName,
  Order,
  OrderLine,
  OrderStatus,
  OrderTotals,
  PaymentMethod,
  SellerAddress,
  ShipTo,
  StatusActorKind,
  StatusChange,
} from '../domain/order.js';

export interface NewOrder {
  readonly id: string;
  readonly number: string;
  readonly checkoutId: string;
  readonly checkoutPosition: number;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly sellerIsPlatform: boolean;
  readonly paymentMethod: PaymentMethod;
  readonly deliveryFee: Money;
  readonly roundingAmount: Money;
  readonly shipTo: ShipTo;
  readonly sellerTaxNumber: string | null;
  readonly sellerLegalName: string | null;
  readonly sellerCommercialRegisterNumber: string | null;
  readonly sellerAddress: SellerAddress | null;
  readonly buyerTaxNumber: string | null;
  readonly placedBy: string;
}

export interface NewOrderLine {
  readonly id: string;
  readonly orderId: string;
  readonly position: number;
  readonly offerId: string;
  readonly quoteId: string | null;
  readonly productId: string;
  readonly categoryId: string;
  readonly itemCode: string | null;
  readonly packQuantity: number | null;
  readonly packUnit: string | null;
  readonly quantity: number;
  readonly listUnitPrice: Money;
  readonly unitPrice: Money;
  readonly tierMinQuantity: number | null;
  readonly taxCategory: string;
  readonly vatPercent: Percent | null;
  readonly vatAmount: Money | null;
  readonly commissionPercent: Percent;
  readonly commissionAmount: Money;
  readonly commissionSource: CommissionSourceRef;
  readonly unitCost: Money | null;
  readonly leadTimeDays: number;
  readonly names: readonly LineName[];
}

export interface NewStatusChange {
  readonly orderId: string;
  readonly fromStatus: OrderStatus | null;
  readonly toStatus: OrderStatus;
  readonly actorKind: StatusActorKind;
  readonly changedBy: string | null;
  readonly reason: string | null;
}

export interface NewShipment extends ShipmentDetails {
  readonly orderId: string;
}

export interface NewOverdueFlag {
  readonly orderId: string;
  readonly kind: OverdueKind;
  readonly dueAt: Date;
  readonly raisedAt: Date;
}

/** An order that passed a deadline and has no flag of that kind yet. */
export interface OverdueCandidate {
  readonly order: Order;
  readonly dueAt: Date;
}

export interface OrderFilter {
  readonly status?: OrderStatus | undefined;
  /** Orders whose flag of this kind is open, or of either kind with `any`. */
  readonly overdue?: OverdueKind | 'any' | undefined;
  /** The last id of the previous page. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/** The orders desk reads across every organization and seller. */
export interface StaffOrderFilter extends OrderFilter {
  readonly sellerId?: string | undefined;
  readonly organizationId?: string | undefined;
  /** Cairo calendar days, `yyyy-mm-dd`, both included. */
  readonly placedFrom?: string | undefined;
  readonly placedTo?: string | undefined;
  /** An order number (1042-1) or a checkout number (1042), which finds every order of the checkout. */
  readonly number?: string | undefined;
}

/** Orders, lines and the status history: lines and history are inserted and read, never changed. */
export interface OrdersRepository {
  /** The checkout's number, drawn from the sequence the first time the checkout asks. */
  checkoutNumber(checkoutId: string): Promise<bigint>;
  countForCheckout(checkoutId: string): Promise<number>;
  insert(order: NewOrder): Promise<Order>;
  /** Inserts the lines with their names; answers them by position. */
  insertLines(lines: readonly NewOrderLine[]): Promise<readonly OrderLine[]>;
  insertStatusChange(change: NewStatusChange): Promise<StatusChange>;
  find(orderId: string): Promise<Order | undefined>;
  /**
   * Moves the status only from `from` and only at `expectedVersion`, raising the version; undefined
   * when another change came first.
   */
  updateStatus(
    orderId: string,
    from: OrderStatus,
    to: TargetStatus,
    expectedVersion: number,
  ): Promise<Order | undefined>;
  insertShipment(shipment: NewShipment): Promise<Shipment>;
  shipmentOf(orderId: string): Promise<Shipment | undefined>;
  /** Inserts the flag unless the order has one of that kind; undefined then. */
  insertOverdueFlag(flag: NewOverdueFlag): Promise<OverdueFlag | undefined>;
  /** Every flag the orders ever had, oldest first. */
  overdueFlagsOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, readonly OverdueFlag[]>>;
  /** Orders still waiting for the seller `acceptHours` after they were placed, with no such flag yet; oldest first. */
  lateToAccept(now: Date, acceptHours: number, limit: number): Promise<readonly OverdueCandidate[]>;
  /** Accepted orders past their ship-by time with no such flag yet; oldest first. */
  lateToShip(now: Date, limit: number): Promise<readonly OverdueCandidate[]>;
  /** Delivered orders whose delivery was recorded at or before `cutoff`, oldest delivery first. */
  deliveredBefore(
    cutoff: Date,
    limit: number,
  ): Promise<readonly { readonly orderId: string; readonly version: number }[]>;
  /** Newest first, `limit + 1` rows at most so the caller knows whether a next page exists. */
  list(filter: StaffOrderFilter): Promise<readonly Order[]>;
  /** The orders' lines with their names, by position. */
  linesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, readonly OrderLine[]>>;
  /** Lines by id with their names; an unknown id is left out. */
  linesById(lineIds: readonly string[]): Promise<ReadonlyMap<string, OrderLine>>;
  /** The order_totals view. */
  totalsOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, OrderTotals>>;
  /** Oldest first. */
  statusChangesOf(orderId: string): Promise<readonly StatusChange[]>;
  /**
   * Per store, the orders placed (or closed) on the Cairo day `day`, `yyyy-mm-dd`: how many, their
   * lines' total and the commission stored on them.
   */
  storeTotalsOn(step: 'placed' | 'closed', day: string): Promise<readonly StoreOrderTotals[]>;
}

/** One store's orders of a day, as Analytics' nightly check compares them. */
export interface StoreOrderTotals {
  readonly sellerId: string;
  readonly orders: number;
  readonly linesTotal: Money;
  readonly commissionTotal: Money;
}

/** A product as the snapshot copies it. */
export interface SnapshotProduct {
  readonly id: string;
  readonly categoryId: string;
  readonly barcode: string | null;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  /** A Platform tax category code. */
  readonly taxCategory: string;
  readonly translations: readonly { readonly languageCode: string; readonly name: string }[];
}

/** Catalog's products, bound to `CatalogProducts`: what a line freezes about its product. */
export interface ProductSnapshots {
  list(filter: {
    readonly ids: readonly string[];
    readonly includeDeleted: boolean;
    readonly limit: number;
  }): Promise<{ readonly products: readonly SnapshotProduct[] }>;
}

/** Platform's VAT rates, bound to `TaxRates`: the percent of a tax category today. */
export interface TaxRateSource {
  isKnown(code: string): code is TaxCategory;
  percentOn(category: TaxCategory): Promise<Percent | undefined>;
}

/** Commission's rates, bound to `CommissionRates`: the percent in effect for each category of a seller's sale. */
export interface CommissionSource {
  ratesFor(
    sellerId: string,
    categoryIds: readonly (string | null)[],
    at: Date,
  ): Promise<ReadonlyMap<string | null, CommissionRate>>;
  commissionOn(lineTotal: Money, percent: Percent): Money;
}

/** The store's registration as an order copies it for the invoice. */
export interface SellerBilling {
  readonly legalName: string;
  readonly taxNumber: string;
  readonly commercialRegisterNumber: string;
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
}

/** Sellers' directory, bound to `SellerDirectory`: the store as an order copies it. */
export interface SellerSource {
  find(
    sellerId: string,
  ): Promise<
    { readonly id: string; readonly name: string; readonly isPlatform: boolean } | undefined
  >;
  billingDetails(sellerId: string): Promise<SellerBilling | undefined>;
}

/** Organizations' directory, bound to `OrganizationDirectory`: the buyer as an order copies it, and the address it ships to. */
export interface OrganizationSource {
  find(
    organizationId: string,
  ): Promise<
    { readonly id: string; readonly name: string; readonly taxNumber: string | null } | undefined
  >;
  address(organizationId: string, addressId: string): Promise<ShipTo | undefined>;
}

/** Organizations' ownership check: 404 for a stranger, 403 for a member without the role. */
export interface OrganizationAccessPort {
  require(principal: Principal, organizationId: string, role?: 'owner'): Promise<unknown>;
}

/** Sellers' ownership check: 404 for a stranger, 403 for a member without the role. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string, role?: 'owner'): Promise<unknown>;
}

/** Platform's settings, bound to `Settings`: how long a seller has to accept, and the claim window. */
export interface SettingsSource {
  current(): Promise<{ readonly orderAcceptHours: number; readonly claimWindowDays: number }>;
}

/** Payments, bound to `OrderPayments`: whether an order's payment is in, which an InstaPay order needs to ship. */
export interface PaymentCheck {
  isConfirmed(orderId: string): Promise<boolean>;
}

/** Platform's languages: the order to try when picking a name for a response, and the languages an invoice is printed in. */
export interface LanguageOrder {
  order(requested: string): Promise<readonly string[]>;
  /** Active languages in display order, the default first. */
  active(): Promise<readonly { readonly code: string }[]>;
}

/** Platform's governorates, bound to `Regions`: the names of the governorates an invoice prints, in one language. */
export interface RegionNameSource {
  list(language: Language): Promise<readonly { readonly code: string; readonly name: string }[]>;
}

/** Catalog's terms, bound to `CatalogTerms`: the pack units' names in every language, deleted ones too. */
export interface PackUnitSource {
  list(
    kind: 'pack_unit',
    query: { readonly includeDeleted: boolean },
  ): Promise<
    readonly {
      readonly code: string | null;
      readonly translations: readonly { readonly languageCode: string; readonly name: string }[];
    }[]
  >;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const ORDERS_REPOSITORY = Symbol('OrdersRepository');
export const PRODUCT_SNAPSHOTS = Symbol('ProductSnapshots');
export const TAX_RATE_SOURCE = Symbol('TaxRateSource');
export const COMMISSION_SOURCE = Symbol('CommissionSource');
export const SELLER_SOURCE = Symbol('SellerSource');
export const ORGANIZATION_SOURCE = Symbol('OrganizationSource');
export const ORGANIZATION_ACCESS = Symbol('OrganizationAccessPort');
export const SELLER_ACCESS = Symbol('SellerAccessPort');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const REGION_NAME_SOURCE = Symbol('RegionNameSource');
export const PACK_UNIT_SOURCE = Symbol('PackUnitSource');
export const SETTINGS_SOURCE = Symbol('SettingsSource');
export const PAYMENT_CHECK = Symbol('PaymentCheck');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
