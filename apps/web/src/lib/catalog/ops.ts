/**
 * Pure helpers for the catalog's operations screens: the duplicate finder, the product request
 * queue and the picture fetch log. Mirrors `modules/catalog/api/schemas.ts`; the API is the judge.
 */
import type { components } from '@/lib/api/schema';
import { catalogPath, DISPENSING_CLASSES, STORAGE_CLASSES } from './forms';

export type DuplicatePair = components['schemas']['DuplicatePair'];
export type DuplicateProduct = components['schemas']['DuplicateProduct'];
export type ProductRequest = components['schemas']['ProductRequest'];
export type RequestStatus = ProductRequest['status'];
export type ImageFetch = components['schemas']['ImageFetch'];
export type ImageFetchStatus = ImageFetch['status'];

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

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

function href(path: string, entries: Readonly<Record<string, string | undefined>>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
}

// Duplicates

export const duplicatesPath = (): string => catalogPath('/duplicates');

/** What the finder lists by default and the least it accepts. */
export const DEFAULT_MIN_SCORE = 0.5;
export const MIN_SCORE_CHOICES = [0.5, 0.6, 0.7, 0.8, 0.9] as const;

export interface DuplicateFilter {
  readonly productId?: string;
  /** Left out: the API's default. */
  readonly minScore?: number;
  readonly page?: number;
}

export function duplicateFilterFrom(query: Query): DuplicateFilter {
  const productId = uuidOf(query, 'productId');
  const minScore = Number(first(query, 'minScore'));
  const page = Number(first(query, 'page'));
  return {
    ...(productId !== undefined && { productId }),
    ...(Number.isFinite(minScore) &&
      minScore > 0 &&
      minScore <= 1 && { minScore: Math.round(minScore * 100) / 100 }),
    ...(Number.isInteger(page) && page >= 2 && { page }),
  };
}

export const duplicatesHref = (filter: DuplicateFilter, page?: number): string =>
  href(duplicatesPath(), {
    productId: filter.productId,
    minScore: filter.minScore === undefined ? undefined : String(filter.minScore),
    page: page === undefined || page < 2 ? undefined : String(page),
  });

/** A score as a whole percent for the badge. */
export const scorePercent = (score: number): number =>
  Math.max(0, Math.min(100, Math.round(score * 100)));

/** The reasons the finder gives, as message keys (ICU select keys cannot hold an underscore-led word safely). */
export const REASON_KEYS = {
  same_name: 'sameName',
  similar_name: 'similarName',
  same_brand: 'sameBrand',
  same_pack: 'samePack',
  same_category: 'sameCategory',
} as const;
export type ReasonKey = (typeof REASON_KEYS)[keyof typeof REASON_KEYS];
export const reasonKey = (reason: string): ReasonKey | undefined =>
  (REASON_KEYS as Record<string, ReasonKey>)[reason];

/** The merge body: the duplicate folds into the survivor; both versions guard against a stale page. */
export const mergeBody = (duplicate: DuplicateProduct, survivor: DuplicateProduct) => ({
  duplicateId: duplicate.id,
  version: survivor.version,
  duplicateVersion: duplicate.version,
});

/** Pack size as people read it, or nothing. */
export const packOf = (product: Pick<DuplicateProduct, 'packQuantity' | 'packUnitCode'>): string =>
  product.packQuantity === null
    ? ''
    : `${String(product.packQuantity)} ${product.packUnitCode ?? ''}`.trim();

// Product requests (staff)

export const requestsPath = (sub = ''): string => catalogPath(`/requests${sub}`);
export const requestPath = (requestId: string): string => requestsPath(`/${requestId}`);

export const REQUEST_STATUSES = [
  'open',
  'approved',
  'rejected',
  'withdrawn',
] as const satisfies readonly RequestStatus[];
export const isRequestStatus = (value: unknown): value is RequestStatus =>
  typeof value === 'string' && (REQUEST_STATUSES as readonly string[]).includes(value);

export interface StaffRequestFilter {
  readonly status?: RequestStatus;
  readonly sellerId?: string;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

/** The queue opens on the open requests; `status=all` lists every status. */
export function staffRequestFilterFrom(query: Query): StaffRequestFilter {
  const status = first(query, 'status');
  const sellerId = uuidOf(query, 'sellerId');
  const cursor = uuidOf(query, 'cursor');
  return {
    ...(isRequestStatus(status) ? { status } : status === 'all' ? {} : { status: 'open' }),
    ...(sellerId !== undefined && { sellerId }),
    ...(cursor !== undefined && { cursor }),
  };
}

export const requestsHref = (filter: StaffRequestFilter, cursor?: string): string =>
  href(requestsPath(), {
    status: filter.status ?? 'all',
    sellerId: filter.sellerId,
    cursor,
  });

export const MAX_REJECTION_REASON_LENGTH = 500;

export interface RejectionValues {
  reason: string;
}

export const rejectBody = (values: Partial<RejectionValues>, version: number) => ({
  version,
  reason: trimmed(values.reason),
});

/** Link the request to a product the catalog has, or create a draft from it. */
export const APPROVAL_MODES = ['link', 'draft'] as const;
export type ApprovalMode = (typeof APPROVAL_MODES)[number];
export const isApprovalMode = (value: unknown): value is ApprovalMode =>
  typeof value === 'string' && (APPROVAL_MODES as readonly string[]).includes(value);

export const APPROVAL_FIELDS = [
  'mode',
  'productId',
  'categoryId',
  'brandId',
  'manufacturerId',
  'barcode',
  'packQuantity',
  'packUnitCode',
  'dispensingClass',
  'storageClass',
  'taxCategory',
] as const;
export type ApprovalField = (typeof APPROVAL_FIELDS)[number];

/** Flat: the fields above plus `translations.<lang>.name` per language. */
export type ApprovalValues = Record<string, string>;

export const approvalNameField = (language: string): string => `translations.${language}.name`;

/** What the draft form starts with: the request's name in its own language, barcode and category. */
export function approvalValuesOf(request: ProductRequest): ApprovalValues {
  return {
    mode: request.productId === null ? 'draft' : 'link',
    productId: request.productId ?? '',
    categoryId: request.categoryId ?? '',
    brandId: '',
    manufacturerId: '',
    barcode: request.barcode ?? '',
    packQuantity: '',
    packUnitCode: '',
    dispensingClass: 'otc',
    storageClass: 'ambient',
    taxCategory: '',
    [approvalNameField(request.nameLanguage)]: request.productName,
  };
}

export function approvalValuesFrom(
  formData: FormData,
  languages: readonly string[],
): ApprovalValues {
  const values: ApprovalValues = {};
  for (const field of [...APPROVAL_FIELDS, ...languages.map(approvalNameField)]) {
    const value = formData.get(field);
    if (typeof value === 'string') values[field] = value.trim();
  }
  return values;
}

const optionalId = (value: string | undefined): string | null => {
  const text = trimmed(value);
  return text === '' ? null : text;
};

const optionalNumber = (value: string | undefined): number | null => {
  const text = trimmed(value);
  if (text === '') return null;
  return /^\d{1,7}$/.test(text) ? Number(text) : Number.NaN;
};

/**
 * The approval body: `productId` to link a live product, else the draft to create, which takes
 * the request's photos. Sends the `version` read, so a request decided meanwhile answers 409.
 */
export function approvalBody(
  values: ApprovalValues,
  languages: readonly string[],
  version: number,
) {
  if (values.mode === 'link')
    return { version, productId: trimmed(values.productId).toLowerCase() };
  const translations: Record<string, { name: string }> = {};
  for (const language of languages) {
    const name = trimmed(values[approvalNameField(language)]);
    if (name !== '') translations[language] = { name };
  }
  const dispensingClass = values.dispensingClass;
  const storageClass = values.storageClass;
  return {
    version,
    product: {
      categoryId: trimmed(values.categoryId),
      brandId: optionalId(values.brandId),
      manufacturerId: optionalId(values.manufacturerId),
      barcode: optionalId(values.barcode),
      packQuantity: optionalNumber(values.packQuantity),
      packUnitCode: optionalId(values.packUnitCode),
      dispensingClass: (DISPENSING_CLASSES as readonly string[]).includes(dispensingClass ?? '')
        ? (dispensingClass as (typeof DISPENSING_CLASSES)[number])
        : 'otc',
      storageClass: (STORAGE_CLASSES as readonly string[]).includes(storageClass ?? '')
        ? (storageClass as (typeof STORAGE_CLASSES)[number])
        : 'ambient',
      taxCategory: trimmed(values.taxCategory),
      translations,
    },
  };
}

// Picture fetches

export const imageFetchesPath = (): string => catalogPath('/image-fetches');

export const IMAGE_FETCH_STATUSES = [
  'queued',
  'done',
  'failed',
] as const satisfies readonly ImageFetchStatus[];
export const isImageFetchStatus = (value: unknown): value is ImageFetchStatus =>
  typeof value === 'string' && (IMAGE_FETCH_STATUSES as readonly string[]).includes(value);

export const BADGE_OF_FETCH_STATUS = {
  queued: 'warning',
  done: 'success',
  failed: 'destructive',
} as const satisfies Record<ImageFetchStatus, string>;

export interface ImageFetchFilter {
  readonly productId?: string;
  readonly status?: ImageFetchStatus;
  readonly cursor?: string;
}

export function imageFetchFilterFrom(query: Query): ImageFetchFilter {
  const productId = uuidOf(query, 'productId');
  const status = first(query, 'status');
  const cursor = uuidOf(query, 'cursor');
  return {
    ...(productId !== undefined && { productId }),
    ...(isImageFetchStatus(status) && { status }),
    ...(cursor !== undefined && { cursor }),
  };
}

export const imageFetchesHref = (filter: ImageFetchFilter, cursor?: string): string =>
  href(imageFetchesPath(), { productId: filter.productId, status: filter.status, cursor });

/** The failure words the messages have; `failure` is `<reason>` or `<reason>: <detail>`. */
export const FAILURE_KEYS = {
  product_deleted: 'productDeleted',
  no_requester: 'noRequester',
  too_many_images: 'tooManyImages',
  unsupported_url: 'unsupportedUrl',
  unresolvable_host: 'unresolvableHost',
  private_address: 'privateAddress',
  too_many_redirects: 'tooManyRedirects',
  timeout: 'timeout',
  network: 'network',
  http_error: 'httpError',
  unsupported_type: 'unsupportedType',
  too_large: 'tooLarge',
  empty: 'empty',
} as const;
export type FailureKey = (typeof FAILURE_KEYS)[keyof typeof FAILURE_KEYS];

export function failureOf(failure: string | null): { key?: FailureKey; detail?: string } {
  if (failure === null) return {};
  const [reason, ...rest] = failure.split(':');
  const key = (FAILURE_KEYS as Record<string, FailureKey>)[reason?.trim() ?? ''];
  const detail = rest.join(':').trim();
  return { ...(key !== undefined && { key }), ...(detail !== '' && { detail }) };
}
