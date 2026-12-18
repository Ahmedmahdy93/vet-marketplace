/**
 * Pure helpers for requests for quote: the buyer asks up to five stores for a price on up to
 * twenty products for one of its addresses, each store answers with its own quote, and the buyer
 * turns one into an order. Paths, statuses, filters, the stores a buyer may ask and the bodies of
 * the forms. Nothing here touches Next.js, so the unit tests cover it.
 */
import { Money } from '@vet/money';
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';
import { cairoDay, cairoMidnight, nextDay } from '@/lib/cairo';
import { isPaymentMethod, type PaymentMethod, quantityFrom } from '@/lib/orders/forms';
import { organizationPath } from '@/lib/organizations/forms';
import { SELLER_AREA_SECTIONS, sellerAreaPath } from '@/lib/seller/forms';

export type QuoteRequest = components['schemas']['QuoteRequest'];
export type QuoteRequestItem = components['schemas']['QuoteRequestItem'];
export type Quote = components['schemas']['Quote'];
export type QuoteLine = components['schemas']['QuoteLine'];
export type QuoteProduct = components['schemas']['QuoteProduct'];
export type SellerQuote = components['schemas']['SellerQuote'];
export type SellerQuoteDetail = components['schemas']['SellerQuoteDetail'];
export type SellerQuoteItem = components['schemas']['SellerQuoteItem'];
export type AcceptedQuote = components['schemas']['AcceptedQuote'];

// Paths

export const quotesPath = (organizationId: string): string =>
  organizationPath(organizationId, '/quotes');

export const quoteRequestPath = (organizationId: string, requestId: string): string =>
  organizationPath(organizationId, `/quotes/${requestId}`);

export const newQuoteRequestPath = (organizationId: string): string =>
  organizationPath(organizationId, '/quotes/new');

export const myQuotesPath = (sellerId: string): string =>
  sellerAreaPath(sellerId, SELLER_AREA_SECTIONS.quotes);

export const myQuotePath = (sellerId: string, quoteId: string): string =>
  sellerAreaPath(sellerId, `/quotes/${quoteId}`);

/** Every request with every store's answer, for staff to read. */
export const deskQuotesPath = (): string => adminPath('/quotes');

export const deskQuotePath = (requestId: string): string => adminPath(`/quotes/${requestId}`);

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const href = (path: string, entries: Record<string, string | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

/** The new request for one product, from its page, with the packs the buyer typed there. */
export const quoteForProductHref = (
  organizationId: string,
  productId: string,
  quantity?: number,
): string =>
  href(newQuoteRequestPath(organizationId), {
    productId,
    quantity: quantity === undefined ? undefined : String(quantity),
  });

/** The new request for the products of the person's cart, with the cart's quantities. */
export const quoteForCartHref = (organizationId: string): string =>
  href(newQuoteRequestPath(organizationId), { from: 'cart' });

/** A request's page right after it was sent, which says so. */
export const sentRequestHref = (organizationId: string, requestId: string): string =>
  href(quoteRequestPath(organizationId, requestId), { sent: '1' });

// Statuses

export const REQUEST_STATUSES = ['open', 'closed'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const isRequestStatus = (value: unknown): value is RequestStatus =>
  typeof value === 'string' && (REQUEST_STATUSES as readonly string[]).includes(value);

export const QUOTE_STATUSES = [
  'requested',
  'submitted',
  'declined',
  'withdrawn',
  'accepted',
  'rejected',
  'expired',
  'cancelled',
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const isQuoteStatus = (value: unknown): value is QuoteStatus =>
  typeof value === 'string' && (QUOTE_STATUSES as readonly string[]).includes(value);

type BadgeVariant = 'neutral' | 'success' | 'warning' | 'destructive' | 'outline';

/** An open request waits on someone; a closed one is over, whatever came of it. */
export const BADGE_OF_REQUEST_STATUS = {
  open: 'warning',
  closed: 'neutral',
} as const satisfies Record<RequestStatus, BadgeVariant>;

/**
 * A quote waiting for the store's prices is a warning, prices waiting for the buyer an outline, an
 * order a success. Every other ending is ordinary: a buyer asks several stores and takes one.
 */
export const BADGE_OF_QUOTE_STATUS = {
  requested: 'warning',
  submitted: 'outline',
  accepted: 'success',
  declined: 'neutral',
  withdrawn: 'neutral',
  rejected: 'neutral',
  expired: 'neutral',
  cancelled: 'neutral',
} as const satisfies Record<QuoteStatus, BadgeVariant>;

/** A product of a request as the quote pages name it. */
export interface ItemName {
  readonly name: string;
  readonly language: string;
  /** The pack, written out (`100 ml`). */
  readonly pack?: string | undefined;
}

/** The quotes that gave prices at least once: how many of the asked stores answered. */
export const pricedCount = (quotes: readonly { readonly revision: number }[]): number =>
  quotes.filter((quote) => quote.revision > 0).length;

/** Whether a quoted price is below the store's own price for those packs, so the page shows both. */
export const isDiscounted = (line: {
  readonly unitPrice: string;
  readonly listUnitPrice: string;
}): boolean => Money.of(line.unitPrice).lt(Money.of(line.listUnitPrice));

// Lists

export interface QuoteRequestFilter {
  readonly status?: RequestStatus;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

export function quoteRequestFilterFrom(query: Query): QuoteRequestFilter {
  const status = first(query, 'status');
  const cursor = first(query, 'cursor');
  return {
    ...(isRequestStatus(status) && { status }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

export const quoteRequestsHref = (
  organizationId: string,
  filter: QuoteRequestFilter,
  cursor?: string,
): string => href(quotesPath(organizationId), { status: filter.status, cursor });

export interface SellerQuoteFilter {
  readonly status?: QuoteStatus;
  readonly cursor?: string;
}

export function sellerQuoteFilterFrom(query: Query): SellerQuoteFilter {
  const status = first(query, 'status');
  const cursor = first(query, 'cursor');
  return {
    ...(isQuoteStatus(status) && { status }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

export const myQuotesHref = (
  sellerId: string,
  filter: SellerQuoteFilter,
  cursor?: string,
): string => href(myQuotesPath(sellerId), { status: filter.status, cursor });

/** Staff's list of requests: by status, and narrowed to a buyer or to a store asked. */
export interface DeskQuoteFilter {
  readonly status?: RequestStatus;
  readonly organizationId?: string;
  readonly sellerId?: string;
  readonly cursor?: string;
}

export function deskQuoteFilterFrom(query: Query): DeskQuoteFilter {
  const status = first(query, 'status');
  const organizationId = first(query, 'organizationId');
  const sellerId = first(query, 'sellerId');
  const cursor = first(query, 'cursor');
  return {
    ...(isRequestStatus(status) && { status }),
    ...(UUID.test(organizationId) && { organizationId: organizationId.toLowerCase() }),
    ...(UUID.test(sellerId) && { sellerId: sellerId.toLowerCase() }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

export const deskQuotesHref = (filter: DeskQuoteFilter, cursor?: string): string =>
  href(deskQuotesPath(), { ...filter, cursor });

/** The query the API takes for staff's list: only what is set. */
export function deskQuoteQuery(filter: DeskQuoteFilter): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'string' && value !== '') query[key] = value;
  }
  return query;
}

/** Whether the request page was opened right after the request went out (`?sent=1`). */
export const sentFrom = (query: Query): boolean => first(query, 'sent') === '1';

// Asking

export const MAX_QUOTE_ITEMS = 20;
export const MAX_QUOTE_STORES = 5;
export const MAX_QUOTE_QUANTITY = 100_000;
export const MAX_QUOTE_NOTE_LENGTH = 1000;
export const MAX_QUOTE_REASON_LENGTH = 500;
/** An amount in pounds with at most two decimals, as the price and fee fields take it. */
export const AMOUNT_PATTERN = '\\d{1,13}(\\.\\d{1,2})?';

/** What a new request starts from: one product from its page, or the cart's products. */
export type QuoteSource =
  | { readonly kind: 'product'; readonly productId: string; readonly quantity: number }
  | { readonly kind: 'cart' };

export function quoteSourceFrom(query: Query): QuoteSource | undefined {
  if (first(query, 'from') === 'cart') return { kind: 'cart' };
  const productId = first(query, 'productId');
  if (!UUID.test(productId)) return undefined;
  const quantity = quantityFrom(first(query, 'quantity'));
  return {
    kind: 'product',
    productId: productId.toLowerCase(),
    quantity: quantity === 0 ? 1 : Math.min(quantity, MAX_QUOTE_QUANTITY),
  };
}

/** A product the request asks about, with the packs wanted. */
export interface DraftItem {
  readonly productId: string;
  readonly quantity: number;
}

/**
 * The cart's products as a request's items: each product once, its quantities added up (a product
 * sold by two stores is two cart lines), in the cart's order, at most twenty.
 */
export function draftItemsFromCart(
  lines: readonly { readonly productId: string; readonly quantity: number }[],
): DraftItem[] {
  const quantities = new Map<string, number>();
  for (const line of lines) {
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
  }
  return [...quantities].slice(0, MAX_QUOTE_ITEMS).map(([productId, quantity]) => ({
    productId,
    quantity: Math.min(quantity, MAX_QUOTE_QUANTITY),
  }));
}

/** The query that brings the new request back with another address: the same products. */
export function sourceParams(source: QuoteSource): Record<string, string> {
  return source.kind === 'cart'
    ? { from: 'cart' }
    : { productId: source.productId, quantity: String(source.quantity) };
}

/**
 * The address a new request goes to: the one in `?addressId=` while the organization still has it,
 * else the cart's, else the default one, else the first.
 */
export function chosenAddress<A extends { readonly id: string; readonly isDefault: boolean }>(
  addresses: readonly A[],
  query: Query,
  cartAddressId?: string | null,
): A | undefined {
  const asked = first(query, 'addressId').toLowerCase();
  return (
    addresses.find((address) => address.id === asked) ??
    addresses.find((address) => address.id === cartAddressId) ??
    addresses.find((address) => address.isDefault) ??
    addresses[0]
  );
}

/** A field a failed form sent several times, kept joined with commas (see the actions). */
export const keptList = (
  values: Readonly<Partial<Record<string, string>>>,
  key: string,
): string[] => (values[key] ?? '').split(',').filter((value) => value !== '');

/** An offer as the public offers route lists it for a governorate, as far as choosing stores goes. */
export interface CandidateOffer {
  readonly productId: string;
  readonly seller: { readonly id: string; readonly name: string; readonly isPlatform: boolean };
}

/** A store the buyer may ask: it sells at least one of the products to the address's governorate. */
export interface StoreChoice {
  readonly sellerId: string;
  readonly name: string;
  readonly isPlatform: boolean;
  /** The request's products the store sells there. */
  readonly productIds: readonly string[];
}

/**
 * The stores that can quote, the ones selling more of the products first; among equals, the order
 * the API ranked their offers in (stock, price, the store's score).
 */
export function storeChoices(offers: readonly CandidateOffer[]): StoreChoice[] {
  const stores = new Map<string, { name: string; isPlatform: boolean; productIds: string[] }>();
  for (const offer of offers) {
    const store = stores.get(offer.seller.id) ?? {
      name: offer.seller.name,
      isPlatform: offer.seller.isPlatform,
      productIds: [],
    };
    if (!store.productIds.includes(offer.productId)) store.productIds.push(offer.productId);
    stores.set(offer.seller.id, store);
  }
  return [...stores]
    .map(([sellerId, store], rank) => ({ sellerId, ...store, rank }))
    .sort((a, b) => b.productIds.length - a.productIds.length || a.rank - b.rank)
    .map(({ sellerId, name, isPlatform, productIds }) => ({
      sellerId,
      name,
      isPlatform,
      productIds,
    }));
}

const strings = (formData: FormData, key: string): string[] =>
  formData.getAll(key).filter((value): value is string => typeof value === 'string');

/**
 * A request's body from its form: one `productId` field per product still listed, with the packs
 * in `quantity-<productId>`, the address, the `sellerIds` ticked and the note. A quantity that is
 * not a whole number goes as 0, so the API names the field.
 */
export function quoteRequestBody(formData: FormData): {
  addressId: string;
  items: { productId: string; quantity: number }[];
  sellerIds: string[];
  note?: string;
} {
  const productIds = [...new Set(strings(formData, 'productId'))];
  const addressId = formData.get('addressId');
  const note = (formData.get('note') as string | null)?.trim() ?? '';
  return {
    addressId: typeof addressId === 'string' ? addressId : '',
    items: productIds.map((productId) => ({
      productId,
      quantity: quantityFrom(formData.get(`quantity-${productId}`)),
    })),
    sellerIds: [...new Set(strings(formData, 'sellerIds'))],
    ...(note !== '' && { note }),
  };
}

/**
 * The API names a request's fields by position (`/items/2/quantity`, `/sellerIds/1`); the form
 * by product and store.
 */
export function quoteRequestFieldNames(body: {
  readonly items: readonly { productId: string }[];
  readonly sellerIds: readonly string[];
}): Record<string, string> {
  const names: Record<string, string> = {};
  body.items.forEach(({ productId }, at) => {
    const field = `quantity-${productId}`;
    names[`items.${String(at)}`] = field;
    names[`items.${String(at)}.productId`] = field;
    names[`items.${String(at)}.quantity`] = field;
  });
  body.sellerIds.forEach((sellerId, at) => {
    names[`sellerIds.${String(at)}`] = `seller-${sellerId}`;
  });
  return names;
}

// Accepting and rejecting

/**
 * Accepting a quote: the version the page showed, the method ticked (else the first the store
 * takes), and whether the request's other quotes close with it (the default).
 */
export function acceptBody(
  formData: FormData,
  version: number,
  methods: readonly PaymentMethod[],
): { version: number; paymentMethod: PaymentMethod; closeOtherQuotes: boolean } {
  const method = formData.get('paymentMethod');
  return {
    version,
    paymentMethod: isPaymentMethod(method) ? method : (methods[0] ?? 'cod'),
    closeOtherQuotes: formData.get('closeOtherQuotes') === 'on',
  };
}

/** A rejection by the buyer or a store's refusal to quote: the reason is optional. */
export function reasonBody(version: number, reason: string): { version: number; reason?: string } {
  const trimmed = reason.trim();
  return trimmed === '' ? { version } : { version, reason: trimmed };
}

// Answering, for the store

/** How long a store's prices may hold, counted in Cairo days from today. */
export const MAX_VALID_DAYS = 30;
export const DEFAULT_VALID_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A Cairo calendar day `days` after another, yyyy-mm-dd. */
const addDays = (day: string, days: number): string => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
};

/**
 * The days a store may pick for "prices hold until": from today to the last day whose end still
 * falls within the API's 30 days from now, the 29th day after today (the 28th in the first hour of
 * a day when the clocks go back in October in between, which adds an hour); a week by default.
 */
export function validityDays(now: Date): { min: string; max: string; suggested: string } {
  const today = cairoDay(now);
  const furthest = addDays(today, MAX_VALID_DAYS - 1);
  const tooFar = Date.parse(validUntilOf(furthest)) - now.getTime() > MAX_VALID_DAYS * DAY_MS;
  return {
    min: today,
    max: tooFar ? addDays(furthest, -1) : furthest,
    suggested: addDays(today, DEFAULT_VALID_DAYS),
  };
}

/** Prices hold through the end of the Cairo day picked: the last second before the next day starts. */
export function validUntilOf(day: string): string {
  return new Date(Date.parse(cairoMidnight(nextDay(day))) - 1000).toISOString();
}

/** The Cairo day a quote's prices hold until, for its form and its page. */
export const validDayOf = (validUntil: string): string => cairoDay(new Date(validUntil));

/** A line of the store's answer as the form shows it: the item it prices and the store's offer. */
export interface AnswerItem {
  readonly itemId: string;
  readonly offerId: string;
}

/**
 * The store's answer from its form: a line for each item ticked in `include-<itemId>`, with its
 * packs and price; the day the prices hold until; the delivery fee (the store's fee to the
 * governorate when left empty) and the note. Wrong values go as typed, so the API names them.
 */
export function submitQuoteBody(
  formData: FormData,
  items: readonly AnswerItem[],
  version: number,
): {
  version: number;
  validUntil: string;
  deliveryFee?: string;
  note?: string;
  lines: { itemId: string; offerId: string; quantity: number; unitPrice: string }[];
} {
  const text = (key: string): string => (formData.get(key) as string | null)?.trim() ?? '';
  const day = text('validUntil');
  const deliveryFee = text('deliveryFee');
  const note = text('note');
  return {
    version,
    validUntil: DAY.test(day) ? validUntilOf(day) : day,
    ...(deliveryFee !== '' && { deliveryFee }),
    ...(note !== '' && { note }),
    lines: items
      .filter(({ itemId }) => formData.get(`include-${itemId}`) === 'on')
      .map(({ itemId, offerId }) => ({
        itemId,
        offerId,
        quantity: quantityFrom(formData.get(`quantity-${itemId}`)),
        unitPrice: text(`price-${itemId}`),
      })),
  };
}

/** The API names an answer's fields by line (`/lines/0/unitPrice`); the form by item. */
export function submitFieldNames(
  lines: readonly { readonly itemId: string }[],
): Record<string, string> {
  const names: Record<string, string> = {};
  lines.forEach(({ itemId }, at) => {
    const line = `lines.${String(at)}`;
    names[line] = `price-${itemId}`;
    names[`${line}.itemId`] = `price-${itemId}`;
    names[`${line}.offerId`] = `price-${itemId}`;
    names[`${line}.unitPrice`] = `price-${itemId}`;
    names[`${line}.quantity`] = `quantity-${itemId}`;
  });
  return names;
}

/** The items the store can price: those its own offer sells to the buyer's governorate. */
export const answerItems = (
  items: readonly { readonly id: string; readonly offer: { readonly offerId: string } | null }[],
): AnswerItem[] =>
  items.flatMap((item) =>
    item.offer === null ? [] : [{ itemId: item.id, offerId: item.offer.offerId }],
  );

/** One row of the store's answer form as it first shows. */
export interface AnswerLineDefaults {
  readonly include: boolean;
  readonly quantity: string;
  readonly price: string;
}

export interface AnswerDefaults {
  readonly lines: Readonly<Record<string, AnswerLineDefaults>>;
  /** The Cairo day the prices hold until. */
  readonly validUntil: string;
  readonly deliveryFee: string;
  readonly note: string;
}

/**
 * What the store's answer form starts with. A first answer offers every item it can price, the
 * packs asked and the offer's own price for them (the most it may quote), a week's validity and
 * its usual fee to the governorate. A new revision starts from the prices sent last time; a day
 * that has passed becomes a week from today.
 */
export function answerDefaults(
  quote: {
    readonly revision: number;
    readonly lines: readonly {
      readonly itemId: string;
      readonly quantity: number;
      readonly unitPrice: string;
    }[];
    readonly validUntil: string | null;
    readonly deliveryFee: string | null;
    readonly defaultDeliveryFee: string | null;
    readonly note: string | null;
    readonly items: readonly {
      readonly id: string;
      readonly quantity: number;
      readonly offer: { readonly unitPrice: string } | null;
    }[];
  },
  now: Date,
): AnswerDefaults {
  const days = validityDays(now);
  const answered = quote.revision > 0;
  const lines: Record<string, AnswerLineDefaults> = {};
  for (const item of quote.items) {
    if (item.offer === null) continue;
    const sent = quote.lines.find((line) => line.itemId === item.id);
    lines[item.id] = answered
      ? {
          include: sent !== undefined,
          quantity: String(sent?.quantity ?? item.quantity),
          price: sent?.unitPrice ?? item.offer.unitPrice,
        }
      : { include: true, quantity: String(item.quantity), price: item.offer.unitPrice };
  }
  const sentDay = answered && quote.validUntil !== null ? validDayOf(quote.validUntil) : undefined;
  return {
    lines,
    validUntil:
      sentDay === undefined || sentDay < days.min
        ? days.suggested
        : sentDay > days.max
          ? days.max
          : sentDay,
    deliveryFee: (answered ? quote.deliveryFee : null) ?? quote.defaultDeliveryFee ?? '',
    note: answered ? (quote.note ?? '') : '',
  };
}
