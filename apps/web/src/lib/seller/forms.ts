/**
 * Pure helpers for the seller dashboard (`/seller`): its paths, the application body, what the
 * overview says about a store's status and the steps it still suggests, the offer and product
 * request lists and the request form. Nothing here touches Next.js, so the unit tests cover it.
 */
import type { components, paths } from '@/lib/api/schema';
import { textValues } from '@/lib/forms';
import {
  type DeliveryZone,
  isOfferStatus,
  type OfferFilter,
  type Seller,
  sellerProfileBody,
  type SellerStatus,
  type SellerStatusChange,
  type SellerValues,
} from '@/lib/sellers/forms';

export type ProductRequest = components['schemas']['ProductRequest'];
export type RequestStatus = ProductRequest['status'];
export type OfferImportResult = components['schemas']['OfferImportResult'];
export type OfferExportQuery = NonNullable<
  paths['/v1/sellers/{sellerId}/offers/export']['get']['parameters']['query']
>;

export const SELLER_AREA_PATH = '/seller';
export const SELLER_APPLY_PATH = '/seller/apply';
export const sellerAreaPath = (sellerId: string, sub = ''): string =>
  `${SELLER_AREA_PATH}/${sellerId}${sub}`;

/** The sections of one store's dashboard, in the order of its tabs. */
export const SELLER_AREA_SECTIONS = {
  overview: '',
  orders: '/orders',
  payments: '/payments',
  quotes: '/quotes',
  claims: '/claims',
  offers: '/offers',
  requests: '/requests',
  statements: '/statements',
  reports: '/reports',
  profile: '/profile',
  zones: '/delivery-zones',
  team: '/team',
} as const;
export type SellerAreaSection = keyof typeof SELLER_AREA_SECTIONS;

export const myOffersPath = (sellerId: string, sub = ''): string =>
  sellerAreaPath(sellerId, `${SELLER_AREA_SECTIONS.offers}${sub}`);
export const myOfferPath = (sellerId: string, offerId: string): string =>
  myOffersPath(sellerId, `/${offerId}`);
export const myRequestsPath = (sellerId: string, sub = ''): string =>
  sellerAreaPath(sellerId, `${SELLER_AREA_SECTIONS.requests}${sub}`);
export const myRequestPath = (sellerId: string, requestId: string): string =>
  myRequestsPath(sellerId, `/${requestId}`);
export const myOrdersPath = (sellerId: string, sub = ''): string =>
  sellerAreaPath(sellerId, `${SELLER_AREA_SECTIONS.orders}${sub}`);
export const myOrderPath = (sellerId: string, orderId: string): string =>
  myOrdersPath(sellerId, `/${orderId}`);
/** The order's invoice, once it is delivered. */
export const myInvoicePath = (sellerId: string, orderId: string): string =>
  myOrdersPath(sellerId, `/${orderId}/invoice`);
/** Opens a proof's receipt for the store's team: a route that answers with a short-lived link. */
export const myProofPath = (sellerId: string, orderId: string, proofId: string): string =>
  myOrdersPath(sellerId, `/${orderId}/proofs/${proofId}`);
export const myPaymentsPath = (sellerId: string): string =>
  sellerAreaPath(sellerId, SELLER_AREA_SECTIONS.payments);
export const myStatementsPath = (sellerId: string, sub = ''): string =>
  sellerAreaPath(sellerId, `${SELLER_AREA_SECTIONS.statements}${sub}`);
export const myStatementPath = (sellerId: string, statementId: string): string =>
  myStatementsPath(sellerId, `/${statementId}`);

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

/** The application: the profile fields alone (only staff mark the platform's own store). */
export const applySellerBody = (values: Partial<SellerValues>) => sellerProfileBody(values);

/**
 * Where `/seller` sends a person: straight to their one store; nowhere (the page shows the
 * choice, or the invitation to apply) when they have none or several.
 */
export function sellerAreaEntry(sellers: readonly { readonly id: string }[]): string | undefined {
  const [only] = sellers;
  return sellers.length === 1 && only !== undefined ? sellerAreaPath(only.id) : undefined;
}

/** The reason staff gave when the store last entered its current status, if they gave one. */
export function latestReason(
  status: SellerStatus,
  changes: readonly SellerStatusChange[],
): string | null {
  for (let at = changes.length - 1; at >= 0; at -= 1) {
    const change = changes[at];
    if (change?.toStatus === status) return change.reason;
  }
  return null;
}

/** Whether the person may change the store: its owners, while it is not closed. */
export const canManage = (seller: Pick<Seller, 'role' | 'status'>): boolean =>
  seller.role === 'owner' && seller.status !== 'closed';

/** Whether the store may list a product now: the API refuses unless it is active. */
export const canListOffers = (seller: Pick<Seller, 'status'>): boolean =>
  seller.status === 'active';

export interface NextStep {
  readonly key: 'zones' | 'offers' | 'team';
  readonly done: boolean;
  readonly href: string;
}

/**
 * What a store still has to set up, in order: the governorates it delivers to (without them no
 * buyer sees its offers), its first offer, and the people who run it. A closed store has nothing
 * left to do.
 */
export function nextSteps(
  seller: Pick<Seller, 'id' | 'status' | 'deliveryZones'>,
  memberCount: number,
  hasLiveOffer: boolean,
): NextStep[] {
  if (seller.status === 'closed') return [];
  return [
    {
      key: 'zones',
      done: seller.deliveryZones.length > 0,
      href: sellerAreaPath(seller.id, SELLER_AREA_SECTIONS.zones),
    },
    { key: 'offers', done: hasLiveOffer, href: myOffersPath(seller.id) },
    {
      key: 'team',
      done: memberCount > 1,
      href: sellerAreaPath(seller.id, SELLER_AREA_SECTIONS.team),
    },
  ];
}

/** The governorates a store delivers to, named in the page's language and in the regions' order. */
export function zoneNames(
  zones: readonly DeliveryZone[],
  regions: readonly { readonly code: string; readonly name: string }[],
): string[] {
  const served = new Set(zones.map((zone) => zone.regionCode));
  return regions.filter((region) => served.has(region.code)).map((region) => region.name);
}

// Lists

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const uuidOf = (query: Query, key: string): string | undefined => {
  const value = first(query, key);
  return UUID.test(value) ? value.toLowerCase() : undefined;
};

const href = (path: string, entries: Record<string, string | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

// Offers

/** The store's offers with `filter` applied; `cursor` asks for the page after it. */
export const myOffersHref = (sellerId: string, filter: OfferFilter, cursor?: string): string =>
  href(myOffersPath(sellerId), { status: filter.status, productId: filter.productId, cursor });

/** The new-offer page, with a product already found (an approved request names it). */
export const newOfferHref = (sellerId: string, productId?: string): string =>
  href(myOffersPath(sellerId, '/new'), { productId });

/** The web route that streams the store's offers file; `template` gives the header alone. */
export const myOffersExportHref = (
  sellerId: string,
  query: { readonly status?: string | undefined; readonly template?: boolean | undefined } = {},
): string =>
  href(myOffersPath(sellerId, '/export'), {
    status: query.status,
    template: query.template === true ? 'true' : undefined,
  });

/** The API's answer when rows of the offers file failed: its errors become the screen's table. */
export const OFFER_IMPORT_INVALID = 'offers.import_invalid';

/** The export parameters of the browser's request that the API knows; the rest is dropped. */
export function offerExportParams(params: URLSearchParams): OfferExportQuery {
  const status = params.get('status') ?? '';
  return {
    ...(isOfferStatus(status) && { status }),
    ...(params.get('template') === 'true' && { template: 'true' }),
  };
}

export interface ProductChoice {
  readonly id: string;
  readonly name: string;
  /** What tells lookalikes apart: the brand and the pack, or the barcode. */
  readonly caption: string | null;
}

/** A product the search found, as the offer form's picker shows it. */
export function productChoice(product: {
  readonly id: string;
  readonly name: string;
  readonly brand: { readonly name: string } | null;
  readonly pack: { readonly quantity: number; readonly unitName: string } | null;
}): ProductChoice {
  const parts = [
    product.brand?.name,
    product.pack === null ? undefined : `${String(product.pack.quantity)} ${product.pack.unitName}`,
  ].filter((part) => part !== undefined);
  return {
    id: product.id,
    name: product.name,
    caption: parts.length === 0 ? null : parts.join(' · '),
  };
}

// Product requests

export const REQUEST_STATUSES = [
  'open',
  'approved',
  'rejected',
  'withdrawn',
] as const satisfies readonly RequestStatus[];

export const isRequestStatus = (value: unknown): value is RequestStatus =>
  typeof value === 'string' && (REQUEST_STATUSES as readonly string[]).includes(value);

export const BADGE_OF_REQUEST_STATUS = {
  open: 'warning',
  approved: 'success',
  rejected: 'destructive',
  withdrawn: 'neutral',
} as const satisfies Record<RequestStatus, string>;

export interface RequestFilter {
  readonly status?: RequestStatus;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

export function requestFilterFrom(query: Query): RequestFilter {
  const status = first(query, 'status');
  const cursor = uuidOf(query, 'cursor');
  return {
    ...(isRequestStatus(status) && { status }),
    ...(cursor !== undefined && { cursor }),
  };
}

export const myRequestsHref = (sellerId: string, filter: RequestFilter, cursor?: string): string =>
  href(myRequestsPath(sellerId), { status: filter.status, cursor });

export const REQUEST_FIELDS = [
  'productName',
  'brandText',
  'barcode',
  'packText',
  'categoryId',
  'details',
] as const;
export type RequestField = (typeof REQUEST_FIELDS)[number];
export type RequestValues = Record<RequestField, string>;

export const MAX_REQUEST_NAME_LENGTH = 200;
export const MAX_BRAND_TEXT_LENGTH = 160;
export const MAX_PACK_TEXT_LENGTH = 80;
export const MAX_REQUEST_DETAILS_LENGTH = 2000;
export const MAX_REQUEST_PHOTOS = 3;

export const requestValuesFrom = (formData: FormData): Partial<RequestValues> =>
  textValues(formData, REQUEST_FIELDS);

/** The keys of the photos the browser put in the bucket, one `imageKeys` field each. */
export const photoKeysFrom = (formData: FormData): string[] =>
  formData
    .getAll('imageKeys')
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => value !== '');

/**
 * The request as the API wants it: the name, and the rest only when given (an empty field is
 * null, not an empty text the API would refuse). The API judges the barcode and the keys.
 */
export function requestBody(values: Partial<RequestValues>, imageKeys: readonly string[]) {
  const field = (name: RequestField): string => trimmed(values[name]);
  const nullable = (name: RequestField): string | null => (field(name) === '' ? null : field(name));
  return {
    productName: field('productName'),
    brandText: nullable('brandText'),
    barcode: nullable('barcode'),
    packText: nullable('packText'),
    categoryId: nullable('categoryId'),
    details: nullable('details'),
    imageKeys: [...imageKeys],
  };
}

export interface CategoryChoice {
  readonly id: string;
  readonly name: string;
  readonly children: readonly { readonly id: string; readonly name: string }[];
}

/** The public category tree as the request form's select shows it: groups with their children. */
export const categoryChoices = (
  tree: readonly {
    readonly id: string;
    readonly name: string;
    readonly children: readonly { readonly id: string; readonly name: string }[];
  }[],
): CategoryChoice[] =>
  tree.map((category) => ({
    id: category.id,
    name: category.name,
    children: category.children.map((child) => ({ id: child.id, name: child.name })),
  }));

/** The name of a category anywhere in the public tree, or undefined for an unknown id. */
export function categoryName(
  tree: readonly CategoryChoice[],
  categoryId: string | null,
): string | undefined {
  if (categoryId === null) return undefined;
  for (const category of tree) {
    if (category.id === categoryId) return category.name;
    const child = category.children.find((candidate) => candidate.id === categoryId);
    if (child !== undefined) return child.name;
  }
  return undefined;
}
