import type { Language } from '@vet/i18n';
import type { Money } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PublishInput } from '../../../shared/events/module-outbox.js';
import type {
  OfferCheck,
  OfferCheckRequest,
  PublicOffer,
  ReserveStockInput,
} from '../../offers/index.js';
import type { PlacedOrder, PlaceOrderInput } from '../../orders/index.js';
import type { OpenPaymentInput } from '../../payments/index.js';
import type { FeatureSwitchKey } from '../../platform/index.js';
import type {
  CancelCause,
  PaymentMethod,
  Quote,
  QuoteLine,
  QuoteRequest,
  QuoteStatus,
  RequestItem,
  RequestStatus,
} from '../domain/quote.js';

export interface NewQuoteRequest {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly requestedBy: string;
  readonly addressId: string;
  readonly regionCode: string;
  readonly note: string | null;
  readonly noteLanguage: Language | null;
  readonly answerBy: Date;
  /** In the order the buyer listed them. */
  readonly items: readonly { readonly productId: string; readonly quantity: number }[];
  /** One quote each, in the order the buyer listed them. */
  readonly sellers: readonly { readonly sellerId: string; readonly sellerName: string }[];
}

export interface NewQuoteLine {
  readonly quoteId: string;
  readonly revision: number;
  readonly requestItemId: string;
  readonly position: number;
  readonly offerId: string;
  readonly productId: string;
  readonly quantity: number;
  readonly unitPrice: Money;
  readonly listUnitPrice: Money;
}

/** The columns a step sets; the status always, the rest when the step names them. */
export interface QuoteChange {
  readonly status: QuoteStatus;
  readonly revision?: number;
  readonly validUntil?: Date;
  readonly deliveryFee?: Money;
  readonly sellerNote?: string | null;
  readonly sellerNoteLanguage?: Language | null;
  readonly submittedAt?: Date;
  readonly submittedBy?: string;
  readonly closedAt?: Date;
  readonly closedBy?: string | null;
  readonly reason?: string | null;
  readonly cancelledBecause?: CancelCause;
  readonly orderId?: string;
}

export interface RequestFilter {
  readonly organizationId?: string | undefined;
  /** Requests that asked this store (staff). */
  readonly sellerId?: string | undefined;
  readonly status?: RequestStatus | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface SellerQuoteFilter {
  readonly sellerId: string;
  readonly status?: QuoteStatus | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/** An open quote whose time ran out. */
export interface DueQuote {
  readonly quoteId: string;
  readonly requestId: string;
}

/**
 * Requests, their items, the quotes and their lines. A step on a quote locks its request, then
 * every quote of the request in id order (`lockQuotesOf`), so two steps on one request run one
 * after the other and never deadlock.
 */
export interface QuotesRepository {
  /** The request, its items and one `requested` quote per store, in one go. */
  insertRequest(request: NewQuoteRequest): Promise<{
    readonly request: QuoteRequest;
    readonly items: readonly RequestItem[];
    readonly quotes: readonly Quote[];
  }>;
  findRequest(id: string): Promise<QuoteRequest | undefined>;
  findRequests(ids: readonly string[]): Promise<ReadonlyMap<string, QuoteRequest>>;
  /** Locked until the transaction ends. */
  lockRequest(id: string): Promise<QuoteRequest | undefined>;
  /** Newest first, `limit` + 1 rows so the caller knows whether a page follows. */
  listRequests(filter: RequestFilter): Promise<readonly QuoteRequest[]>;
  /** Open to closed; undefined when it was closed already. */
  closeRequest(id: string, now: Date): Promise<QuoteRequest | undefined>;
  /** A quote of the request moved: its version grows, so a buyer's stale cancel answers 409. */
  touchRequest(id: string): Promise<void>;
  /** By position. */
  itemsOf(requestIds: readonly string[]): Promise<ReadonlyMap<string, readonly RequestItem[]>>;
  findQuote(id: string): Promise<Quote | undefined>;
  /** By id, the order they were made in. */
  quotesOf(requestIds: readonly string[]): Promise<ReadonlyMap<string, readonly Quote[]>>;
  /** The request's quotes locked until the transaction ends, in id order. */
  lockQuotesOf(requestId: string): Promise<readonly Quote[]>;
  /** Newest first, `limit` + 1 rows. */
  listSellerQuotes(filter: SellerQuoteFilter): Promise<readonly Quote[]>;
  /** One step: only from one of `from` at `expectedVersion`; undefined otherwise. */
  updateQuote(
    id: string,
    from: readonly QuoteStatus[],
    expectedVersion: number,
    change: QuoteChange,
    now: Date,
  ): Promise<Quote | undefined>;
  insertLines(lines: readonly NewQuoteLine[]): Promise<readonly QuoteLine[]>;
  /** The lines of each quote's current revision, by position; none for a quote not answered. */
  linesOf(
    quotes: readonly Pick<Quote, 'id' | 'revision'>[],
  ): Promise<ReadonlyMap<string, readonly QuoteLine[]>>;
  /** Open quotes whose time ran out, the longest due first. */
  due(now: Date, limit: number): Promise<readonly DueQuote[]>;
}

/** Offers' catalog, bound to `OfferCatalog`: the offers a store may quote with, and their check. */
export interface OfferSource {
  forProducts(productIds: readonly string[], regionCode: string): Promise<readonly PublicOffer[]>;
  check(
    requests: readonly OfferCheckRequest[],
    regionCode: string | null,
  ): Promise<readonly OfferCheck[]>;
}

/** Offers' stock holds, bound to `StockReservations`: all or nothing for one order. */
export interface StockHolds {
  reserve(input: ReserveStockInput, now: Date): Promise<unknown>;
}

/** What the module reads of a product. */
export interface QuoteProductRecord {
  readonly id: string;
  readonly status: string;
  readonly deletedAt: Date | null;
  /** The product it was merged into, once a duplicate. */
  readonly mergedIntoId: string | null;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  readonly translations: readonly {
    readonly languageCode: string;
    readonly name: string;
    readonly slug: string;
  }[];
}

/** Catalog's products, bound to `CatalogProducts`. */
export interface ProductSource {
  list(filter: {
    readonly ids: readonly string[];
    readonly includeDeleted: boolean;
    readonly limit: number;
  }): Promise<{ readonly products: readonly QuoteProductRecord[] }>;
}

/** Organizations' directory, bound to `OrganizationDirectory`: the buyer's name and the address a request is for. */
export interface OrganizationSource {
  find(organizationId: string): Promise<{ readonly id: string; readonly name: string } | undefined>;
  address(
    organizationId: string,
    addressId: string,
  ): Promise<{ readonly id: string; readonly regionCode: string } | undefined>;
}

/** Organizations' buyer verification, bound to `BuyerVerification`. */
export interface VerificationCheck {
  /** While the switch is on: a business not verified yet; a consumer never waits. */
  awaitsVerification(organizationId: string): Promise<boolean>;
}

/** Organizations' staff blocks, bound to `OrganizationStanding`. */
export interface StandingCheck {
  /** 403 `organizations.organization_blocked` when staff blocked it. */
  assertMayOrder(organizationId: string): Promise<void>;
}

/** Platform's feature switches, bound to `FeatureSwitches`: `quotes` and `buyer_verification`. */
export interface SwitchCheck {
  isEnabled(key: FeatureSwitchKey): Promise<boolean>;
  assertEnabled(key: FeatureSwitchKey): Promise<void>;
}

/** Orders' placement, bound to `OrderPlacement`: the order an accepted quote becomes. */
export interface OrderPlacer {
  place(input: PlaceOrderInput, now: Date): Promise<PlacedOrder>;
}

/** Payments, bound to `OrderPayments`: the methods a store takes, and the order's payment. */
export interface PaymentOpener {
  methodsFor(sellerIds: readonly string[]): Promise<ReadonlyMap<string, readonly PaymentMethod[]>>;
  open(input: OpenPaymentInput): Promise<{
    readonly id: string;
    readonly instapayAddress: string | null;
  }>;
}

/** Organizations' ownership check: 404 for a stranger. */
export interface OrganizationAccessPort {
  require(principal: Principal, organizationId: string, role?: 'owner'): Promise<unknown>;
}

/** Sellers' ownership check: 404 for anyone outside the store's team. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string, role?: 'owner'): Promise<unknown>;
}

/** Platform's languages: the order to try when picking a product's name. */
export interface LanguageOrder {
  order(requested: string): Promise<readonly string[]>;
}

export interface EventPublisher {
  publish<Payload extends Record<string, unknown>>(input: PublishInput<Payload>): Promise<string>;
}

export const QUOTES_REPOSITORY = Symbol('QuotesRepository');
export const OFFER_SOURCE = Symbol('OfferSource');
export const STOCK_HOLDS = Symbol('StockHolds');
export const PRODUCT_SOURCE = Symbol('ProductSource');
export const ORGANIZATION_SOURCE = Symbol('OrganizationSource');
export const VERIFICATION_CHECK = Symbol('VerificationCheck');
export const STANDING_CHECK = Symbol('StandingCheck');
export const SWITCH_CHECK = Symbol('SwitchCheck');
export const ORDER_PLACER = Symbol('OrderPlacer');
export const PAYMENT_OPENER = Symbol('PaymentOpener');
export const ORGANIZATION_ACCESS = Symbol('OrganizationAccessPort');
export const SELLER_ACCESS = Symbol('SellerAccessPort');
export const LANGUAGE_ORDER = Symbol('LanguageOrder');
export const EVENT_PUBLISHER = Symbol('EventPublisher');
