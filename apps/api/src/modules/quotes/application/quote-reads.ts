import { DomainError } from '@vet/contracts';
import { type Language, pickTranslation } from '@vet/i18n';
import type { Money } from '@vet/money';
import {
  buyerActions,
  effectiveStatus,
  type PaymentMethod,
  type Quote,
  type QuoteAction,
  type QuoteLine,
  type QuoteRequest,
  type QuoteStatus,
  type QuoteTotals,
  type RequestItem,
  type RequestStatus,
  sellerActions,
  totalsOf,
} from '../domain/quote.js';
import type {
  LanguageOrder,
  OfferSource,
  PaymentOpener,
  ProductSource,
  QuoteProductRecord,
  QuotesRepository,
} from './ports.js';
import { survivorsOf } from './survivors.js';

export interface ProductName {
  readonly name: string;
  /** The language the name is in. */
  readonly language: string;
  readonly slug: string;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
}

export interface ItemView {
  readonly item: RequestItem;
  /** Null when the catalog no longer has the product. */
  readonly product: ProductName | null;
}

export interface QuoteView {
  readonly quote: Quote;
  /** The status the reader sees: an open quote whose time ran out reads expired. */
  readonly status: QuoteStatus;
  /** The current revision's lines. */
  readonly lines: readonly QuoteLine[];
  readonly totals: QuoteTotals | null;
  /** What the reader may do with it now. */
  readonly actions: readonly QuoteAction[];
  /** How the reader may pay if accepting it: the store's methods now; none unless it may accept. */
  readonly paymentMethods: readonly PaymentMethod[];
}

export interface RequestView {
  readonly request: QuoteRequest;
  readonly items: readonly ItemView[];
  readonly quotes: readonly QuoteView[];
  /** Whether the reader may close the request now. */
  readonly canCancel: boolean;
}

/** The store's own offer on an item's product, priced for the item's packs. */
export interface OwnOffer {
  readonly offerId: string;
  /** The offer's price per pack for that many packs after tiers: a quote may not go above it. */
  readonly unitPrice: Money;
  readonly listUnitPrice: Money;
  readonly tierMinQuantity: number | null;
  /** Packs on hand that no order holds. */
  readonly available: number;
  readonly minOrderQuantity: number;
}

export interface SellerItemView extends ItemView {
  /** The store's offer that can price the item; null when it has none delivering to the governorate. */
  readonly offer: OwnOffer | null;
}

export interface SellerQuoteView {
  readonly request: QuoteRequest;
  readonly items: readonly ItemView[];
  readonly quote: QuoteView;
}

/** A store's quote with what it needs to answer: its offers on the products, and its fee to the governorate. */
export interface SellerQuoteDetail extends SellerQuoteView {
  readonly items: readonly SellerItemView[];
  /** The store's fee to the request's governorate, a quote's delivery fee when it names none. */
  readonly defaultDeliveryFee: Money | null;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

/** Who reads requests: a member of the buyer's organization, or staff (any request, read only). */
export type RequestReader =
  { readonly kind: 'buyer'; readonly organizationId: string } | { readonly kind: 'staff' };

export interface RequestListFilter {
  readonly status?: RequestStatus | undefined;
  /** Staff only: one organization's requests. */
  readonly organizationId?: string | undefined;
  /** Staff only: requests that asked this store. */
  readonly sellerId?: string | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface SellerQuoteListFilter {
  readonly status?: QuoteStatus | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

/**
 * Reading requests and quotes. A buyer reads its organization's requests with every store's quote
 * (404 for another organization's); a store reads only its own quote on a request, with the items
 * and the buyer's note but neither the other stores nor the address; staff read everything. Product
 * names follow the request's language, falling back by Platform's language order.
 */
export class QuoteReads {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly products: ProductSource,
    private readonly offers: OfferSource,
    private readonly languages: LanguageOrder,
    private readonly payments: Pick<PaymentOpener, 'methodsFor'>,
  ) {}

  async requests(
    reader: RequestReader,
    filter: RequestListFilter,
    language: Language,
    now: Date = new Date(),
  ): Promise<Page<RequestView>> {
    const rows = await this.repo.listRequests({
      status: filter.status,
      organizationId: reader.kind === 'buyer' ? reader.organizationId : filter.organizationId,
      sellerId: reader.kind === 'staff' ? filter.sellerId : undefined,
      cursor: filter.cursor,
      limit: filter.limit,
    });
    const page = rows.slice(0, filter.limit);
    return {
      items: await this.requestViews(page, reader, language, now),
      nextCursor: rows.length > filter.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async request(
    reader: RequestReader,
    requestId: string,
    language: Language,
    now: Date = new Date(),
  ): Promise<RequestView> {
    const request = await this.repo.findRequest(requestId);
    if (
      request === undefined ||
      (reader.kind === 'buyer' && request.organizationId !== reader.organizationId)
    ) {
      throw new DomainError('common.not_found');
    }
    const [view] = await this.requestViews([request], reader, language, now);
    if (view === undefined) throw new Error(`Request ${requestId} has no view`);
    return view;
  }

  async sellerQuotes(
    sellerId: string,
    filter: SellerQuoteListFilter,
    language: Language,
    now: Date = new Date(),
  ): Promise<Page<SellerQuoteView>> {
    const rows = await this.repo.listSellerQuotes({ sellerId, ...filter });
    const page = rows.slice(0, filter.limit);
    const requests = await this.repo.findRequests([
      ...new Set(page.map((quote) => quote.requestId)),
    ]);
    const [items, lines] = await Promise.all([
      this.repo.itemsOf([...requests.keys()]),
      this.repo.linesOf(page),
    ]);
    const names = await this.names(
      [...items.values()].flatMap((list) => list.map((item) => item.productId)),
      language,
    );
    const views = page.flatMap((quote): SellerQuoteView[] => {
      const request = requests.get(quote.requestId);
      if (request === undefined) return [];
      return [
        {
          request,
          items: itemViews(items.get(request.id) ?? [], names),
          quote: sellerQuoteView(quote, request, lines.get(quote.id) ?? [], now),
        },
      ];
    });
    return {
      items: views,
      nextCursor: rows.length > filter.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async sellerQuote(
    sellerId: string,
    quoteId: string,
    language: Language,
    now: Date = new Date(),
  ): Promise<SellerQuoteDetail> {
    const quote = await this.repo.findQuote(quoteId);
    if (quote?.sellerId !== sellerId) throw new DomainError('common.not_found');
    const request = await this.repo.findRequest(quote.requestId);
    if (request === undefined) throw new Error(`Quote ${quoteId} has no request`);
    const [items, lines] = await Promise.all([
      this.repo.itemsOf([request.id]).then((map) => map.get(request.id) ?? []),
      this.repo.linesOf([quote]).then((map) => map.get(quote.id) ?? []),
    ]);
    const productIds = items.map((item) => item.productId);
    // A product merged since the request: the store's offer moved to the product that stays.
    const survivors = await survivorsOf(this.products, productIds);
    const [names, passing] = await Promise.all([
      this.names(productIds, language),
      this.offers.forProducts([...new Set(survivors.values())], request.regionCode),
    ]);
    const own = new Map(
      passing
        .filter((offer) => offer.offer.sellerId === sellerId)
        .map((offer) => [offer.offer.productId, offer]),
    );
    const priced = items.flatMap((item) => {
      const offer = own.get(survivors.get(item.productId) ?? item.productId);
      return offer === undefined ? [] : [{ item, offer }];
    });
    const checks = await this.offers.check(
      priced.map(({ item, offer }) => ({ offerId: offer.offer.id, quantity: item.quantity })),
      request.regionCode,
    );
    const offers = new Map<string, OwnOffer>();
    priced.forEach(({ item, offer }, at) => {
      const check = checks[at];
      if (check?.unitPrice === undefined) return;
      offers.set(item.id, {
        offerId: offer.offer.id,
        unitPrice: check.unitPrice,
        listUnitPrice: offer.offer.unitPrice,
        tierMinQuantity: check.tierMinQuantity,
        available: check.available,
        minOrderQuantity: offer.offer.minOrderQuantity,
      });
    });
    return {
      request,
      items: itemViews(items, names).map((view) => ({
        ...view,
        offer: offers.get(view.item.id) ?? null,
      })),
      quote: sellerQuoteView(quote, request, lines, now),
      defaultDeliveryFee: [...own.values()].find((offer) => offer.zone !== null)?.zone?.fee ?? null,
    };
  }

  private async requestViews(
    requests: readonly QuoteRequest[],
    reader: RequestReader,
    language: Language,
    now: Date,
  ): Promise<readonly RequestView[]> {
    if (requests.length === 0) return [];
    const ids = requests.map((request) => request.id);
    const [items, quotes] = await Promise.all([this.repo.itemsOf(ids), this.repo.quotesOf(ids)]);
    const allQuotes = [...quotes.values()].flat();
    const [lines, names] = await Promise.all([
      this.repo.linesOf(allQuotes),
      this.names(
        [...items.values()].flatMap((list) => list.map((item) => item.productId)),
        language,
      ),
    ]);
    const actions = new Map(
      requests.flatMap((request) =>
        (quotes.get(request.id) ?? []).map((quote): [string, readonly QuoteAction[]] => [
          quote.id,
          reader.kind === 'buyer' ? buyerActions(quote, request, now) : [],
        ]),
      ),
    );
    // The stores whose quotes the buyer may accept, asked once: how each takes payment now.
    const acceptable = allQuotes.filter((quote) => actions.get(quote.id)?.includes('accept'));
    const methods =
      acceptable.length === 0
        ? new Map<string, readonly PaymentMethod[]>()
        : await this.payments.methodsFor([...new Set(acceptable.map((quote) => quote.sellerId))]);
    return requests.map((request) => ({
      request,
      items: itemViews(items.get(request.id) ?? [], names),
      quotes: (quotes.get(request.id) ?? []).map((quote) => {
        const quoteActions = actions.get(quote.id) ?? [];
        return {
          quote,
          status: effectiveStatus(quote, request, now),
          lines: lines.get(quote.id) ?? [],
          totals: totalsOf(quote, lines.get(quote.id) ?? []),
          actions: quoteActions,
          paymentMethods: quoteActions.includes('accept')
            ? (methods.get(quote.sellerId) ?? [])
            : [],
        };
      }),
      canCancel: reader.kind === 'buyer' && request.status === 'open',
    }));
  }

  /** Each product's name in the request's language, else the next in Platform's order. */
  private async names(
    productIds: readonly string[],
    language: Language,
  ): Promise<ReadonlyMap<string, ProductName>> {
    const ids = [...new Set(productIds)];
    if (ids.length === 0) return new Map();
    const [{ products }, order] = await Promise.all([
      this.products.list({ ids, includeDeleted: true, limit: ids.length }),
      this.languages.order(language),
    ]);
    return new Map(
      products.flatMap((product): [string, ProductName][] => {
        const name = nameOf(product, order);
        return name === undefined ? [] : [[product.id, name]];
      }),
    );
  }
}

function nameOf(product: QuoteProductRecord, order: readonly string[]): ProductName | undefined {
  const picked = pickTranslation(product.translations, order) ?? product.translations[0];
  if (picked === undefined) return undefined;
  return {
    name: picked.name,
    language: picked.languageCode,
    slug: picked.slug,
    packQuantity: product.packQuantity,
    packUnitCode: product.packUnitCode,
  };
}

function itemViews(
  items: readonly RequestItem[],
  names: ReadonlyMap<string, ProductName>,
): readonly ItemView[] {
  return items.map((item) => ({ item, product: names.get(item.productId) ?? null }));
}

function sellerQuoteView(
  quote: Quote,
  request: QuoteRequest,
  lines: readonly QuoteLine[],
  now: Date,
): QuoteView {
  return {
    quote,
    status: effectiveStatus(quote, request, now),
    lines,
    totals: totalsOf(quote, lines),
    actions: sellerActions(quote, request, now),
    // The store never accepts its own quote.
    paymentMethods: [],
  };
}
