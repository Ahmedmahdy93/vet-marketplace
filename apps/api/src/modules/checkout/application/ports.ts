import type { Money } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type {
  BestOffer,
  OfferCheck,
  OfferCheckRequest,
  ReserveStockInput,
} from '../../offers/index.js';
import type { OrderView, PlacedOrder, PlaceOrderInput } from '../../orders/index.js';
import type { OpenPaymentInput } from '../../payments/index.js';
import type { FeatureSwitchKey } from '../../platform/index.js';
import type { Cart, CartItem, PaymentMethod } from '../domain/cart.js';

export interface NewCartItem {
  readonly cartId: string;
  readonly offerId: string;
  readonly productId: string;
  readonly sellerId: string;
  readonly quantity: number;
  readonly unitPrice: Money;
}

export interface NewCheckout {
  readonly id: string;
  readonly cartId: string;
  readonly organizationId: string;
  readonly placedBy: string;
  readonly number: bigint;
  readonly orderCount: number;
  readonly totalDue: Money;
}

/**
 * Carts, their lines and the checkouts. Every change happens on the open cart locked by
 * `openForUpdate` or `lockOpen` in the same transaction, so two taps on one cart run one after
 * the other.
 */
export interface CartsRepository {
  findOpen(organizationId: string, userId: string): Promise<Cart | undefined>;
  /** The open cart, created when there is none, locked until the transaction ends. */
  openForUpdate(organizationId: string, userId: string): Promise<Cart>;
  /** The open cart locked until the transaction ends; undefined when there is none. */
  lockOpen(organizationId: string, userId: string): Promise<Cart | undefined>;
  /** In the order they were added. */
  items(cartId: string): Promise<readonly CartItem[]>;
  insertItem(item: NewCartItem): Promise<CartItem>;
  updateItem(
    itemId: string,
    changes: { readonly quantity: number; readonly unitPrice: Money },
    now: Date,
  ): Promise<void>;
  deleteItem(itemId: string): Promise<void>;
  setAddress(cartId: string, addressId: string, now: Date): Promise<void>;
  /** Marks the cart changed. */
  touch(cartId: string, now: Date): Promise<void>;
  checkOut(cartId: string, checkoutId: string, now: Date): Promise<void>;
  insertCheckout(checkout: NewCheckout): Promise<void>;
}

/** Offers' catalog, bound to `OfferCatalog`: the re-check of a cart's lines and the best offer on a product. */
export interface OfferSource {
  check(
    requests: readonly OfferCheckRequest[],
    regionCode: string | null,
  ): Promise<readonly OfferCheck[]>;
  bestFor(productIds: readonly string[], regionCode: string | null): Promise<readonly BestOffer[]>;
}

/** Offers' stock holds, bound to `StockReservations`: all or nothing for one order. */
export interface StockHolds {
  reserve(input: ReserveStockInput, now: Date): Promise<unknown>;
}

/** What the cart reads of a product. */
export interface CartProductRecord {
  readonly id: string;
  readonly status: string;
  readonly deletedAt: Date | null;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  readonly translations: readonly {
    readonly languageCode: string;
    readonly name: string;
    readonly slug: string;
  }[];
  /** By position; the first is the main picture. */
  readonly images: readonly { readonly storageKey: string }[];
}

/** Catalog's products, bound to `CatalogProducts`. */
export interface ProductSource {
  list(filter: {
    readonly ids: readonly string[];
    readonly includeDeleted: boolean;
    readonly limit: number;
  }): Promise<{ readonly products: readonly CartProductRecord[] }>;
}

/** Catalog's picture addresses, bound to `CatalogImages`. */
export interface ProductImageUrls {
  url(storageKey: string): Promise<string>;
}

/** An address of the organization, as the cart needs it. */
export interface CartAddress {
  readonly id: string;
  readonly regionCode: string;
  readonly isDefault: boolean;
}

/** Organizations' directory, bound to `OrganizationDirectory`: the addresses an order may go to. */
export interface AddressBook {
  address(organizationId: string, addressId: string): Promise<CartAddress | undefined>;
  addressesOf(organizationId: string): Promise<readonly CartAddress[]>;
}

/** Organizations' buyer verification, bound to `BuyerVerification`. */
export interface VerificationCheck {
  /** While the switch is on: a business not verified yet; a consumer never waits. */
  awaitsVerification(organizationId: string): Promise<boolean>;
}

/** Organizations' staff blocks, bound to `OrganizationStanding`. */
export interface StandingCheck {
  isBlocked(organizationId: string): Promise<boolean>;
  /** 403 `organizations.organization_blocked` when staff blocked it. */
  assertMayOrder(organizationId: string): Promise<void>;
}

/** Platform's feature switches, bound to `FeatureSwitches`. */
export interface SwitchCheck {
  isEnabled(key: FeatureSwitchKey): Promise<boolean>;
}

/** Orders' placement, bound to `OrderPlacement`: one seller's order inside the checkout's transaction. */
export interface OrderPlacer {
  place(input: PlaceOrderInput, now: Date): Promise<PlacedOrder>;
}

/**
 * Payments, bound to `OrderPayments`: the methods each seller takes, and the payment each placed
 * order opens inside the checkout's transaction.
 */
export interface PaymentOpener {
  methodsFor(sellerIds: readonly string[]): Promise<ReadonlyMap<string, readonly PaymentMethod[]>>;
  open(input: OpenPaymentInput): Promise<{
    readonly id: string;
    readonly instapayAddress: string | null;
  }>;
}

/** Orders' reads, bound to `OrderReads`: a past order to repeat. */
export interface OrderHistory {
  forOrganization(organizationId: string, orderId: string): Promise<OrderView>;
}

/** Organizations' ownership check: 404 for a stranger. */
export interface OrganizationAccessPort {
  require(principal: Principal, organizationId: string, role?: 'owner'): Promise<unknown>;
}

/** Platform's languages: the order to try when picking a name for a response. */
export interface LanguageOrder {
  order(requested: string): Promise<readonly string[]>;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const CARTS_REPOSITORY = Symbol('CartsRepository');
export const OFFER_SOURCE = Symbol('OfferSource');
export const STOCK_HOLDS = Symbol('StockHolds');
export const PRODUCT_SOURCE = Symbol('ProductSource');
export const PRODUCT_IMAGE_URLS = Symbol('ProductImageUrls');
export const ADDRESS_BOOK = Symbol('AddressBook');
export const VERIFICATION_CHECK = Symbol('VerificationCheck');
export const STANDING_CHECK = Symbol('StandingCheck');
export const SWITCH_CHECK = Symbol('SwitchCheck');
export const ORDER_PLACER = Symbol('OrderPlacer');
export const ORDER_HISTORY = Symbol('OrderHistory');
export const PAYMENT_OPENER = Symbol('PaymentOpener');
export const ORGANIZATION_ACCESS = Symbol('OrganizationAccessPort');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
