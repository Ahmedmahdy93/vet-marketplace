import type { LanguageSnapshot } from '../../platform/index.js';
import type {
  DispensingClass,
  Product,
  ProductImage,
  ProductIngredient,
  ProductRecord,
  ProductStatus,
  ProductTranslation,
  StorageClass,
} from '../domain/product.js';
import type { Principal } from '../../../shared/auth/principal.js';
import type { PairSignals } from '../domain/duplicates.js';
import type { ProductRequest, ProductRequestStatus } from '../domain/product-request.js';
import type { Term, TermKind, TermRecord, TermTranslation } from '../domain/term.js';

/** Platform's languages, behind a port. */
export interface LanguageDirectory {
  snapshot(): Promise<LanguageSnapshot>;
  /** The languages to try, in order, when reading a translated row for `requested`. */
  order(requested: string): Promise<readonly string[]>;
}
export const LANGUAGE_DIRECTORY = Symbol('LanguageDirectory');

/** The module's outbox, behind a port. */
export interface EventPublisher {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly sequenceNumber: number;
    readonly payload: Record<string, unknown>;
  }): Promise<string>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

export interface NewTermRecord {
  readonly code: string | null;
  readonly parentId: string | null;
  readonly level: number | null;
  readonly position: number | null;
  readonly updatedBy: string;
}

export interface TermRecordChanges {
  readonly parentId?: string | null | undefined;
  readonly level?: number | null | undefined;
  readonly position?: number | undefined;
}

export interface TermListFilter {
  readonly includeDeleted: boolean;
  /** Categories: `null` for the top level, an id for one parent's children; left out for all. */
  readonly parentId?: string | null | undefined;
}

export interface TermsRepository {
  /** Deleted terms too: admin screens show them. */
  find(kind: TermKind, id: string): Promise<Term | undefined>;
  findByCode(kind: TermKind, code: string): Promise<Term | undefined>;
  /** A category or brand that has, or once had, `slug` in `languageCode`, and whether that is still its address. */
  findBySlug(
    kind: TermKind,
    languageCode: string,
    slug: string,
  ): Promise<{ readonly term: Term; readonly current: boolean } | undefined>;
  /** Ordered by position, then creation, with every translation. */
  list(kind: TermKind, filter: TermListFilter): Promise<readonly Term[]>;
  /** Undefined when the kind's code is already taken. */
  insert(kind: TermKind, record: NewTermRecord, now: Date): Promise<TermRecord | undefined>;
  /** Applies `changes` and bumps the version when it still is `expectedVersion`; undefined when it moved on. */
  update(
    kind: TermKind,
    id: string,
    changes: TermRecordChanges,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<TermRecord | undefined>;
  softDelete(
    kind: TermKind,
    id: string,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<TermRecord | undefined>;
  /** The row and its translations; the kind has no slug history. */
  delete(term: TermRecord): Promise<void>;
  /** True when the slug now belongs to the term, new or already its own; false when another term has it. */
  reserveSlug(term: TermRecord, languageCode: string, slug: string): Promise<boolean>;
  upsertTranslation(term: TermRecord, translation: TermTranslation): Promise<void>;
  /** Another term of the kind has this name in the language, case ignored. */
  isNameTaken(
    kind: TermKind,
    languageCode: string,
    name: string,
    exceptKey: string,
  ): Promise<boolean>;
  hasActiveChildren(categoryId: string): Promise<boolean>;
  /** Products or other rows still point at the term. */
  isInUse(term: TermRecord): Promise<boolean>;
}
export const TERMS_REPOSITORY = Symbol('TermsRepository');

/** Platform's tax categories, behind a port. */
export interface TaxCategoryDirectory {
  isKnown(code: string): boolean;
}
export const TAX_CATEGORY_DIRECTORY = Symbol('TaxCategoryDirectory');

/** The uploads bucket, behind a port: product images are objects the browser uploaded there, or that the worker fetched into it. */
export interface ImageStorage {
  head(
    key: string,
  ): Promise<{ readonly contentType: string | undefined; readonly sizeBytes: number } | undefined>;
  delete(key: string): Promise<void>;
  write(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
}
export const IMAGE_STORAGE = Symbol('ImageStorage');

/** Where a stored image can be fetched from: the public files host once it exists, else a signed link. */
export interface ImageUrls {
  url(storageKey: string): Promise<string>;
}
export const IMAGE_URLS = Symbol('ImageUrls');

export interface NewProductRecord {
  readonly categoryId: string;
  readonly brandId: string | null;
  readonly manufacturerId: string | null;
  readonly barcode: string | null;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  readonly dispensingClass: DispensingClass;
  readonly storageClass: StorageClass;
  readonly taxCategory: string;
  readonly updatedBy: string;
}

export interface ProductRecordChanges {
  readonly categoryId?: string | undefined;
  readonly brandId?: string | null | undefined;
  readonly manufacturerId?: string | null | undefined;
  readonly barcode?: string | null | undefined;
  readonly packQuantity?: number | null | undefined;
  readonly packUnitCode?: string | null | undefined;
  readonly dispensingClass?: DispensingClass | undefined;
  readonly storageClass?: StorageClass | undefined;
  readonly taxCategory?: string | undefined;
  readonly status?: ProductStatus | undefined;
  readonly publishedAt?: Date | undefined;
  readonly deletedAt?: Date | undefined;
  /** With `deletedAt`: the product was merged into this one. */
  readonly mergedIntoId?: string | undefined;
}

export interface ProductListFilter {
  readonly includeDeleted: boolean;
  readonly status?: ProductStatus | undefined;
  /** Products in any of these categories. */
  readonly categoryIds?: readonly string[] | undefined;
  readonly brandId?: string | undefined;
  readonly manufacturerId?: string | undefined;
  readonly speciesCode?: string | undefined;
  /** Only products with no row in this language. */
  readonly missingLanguage?: string | undefined;
  /** A piece of a name in any language, case ignored, or the whole barcode. */
  readonly q?: string | undefined;
  /** Only these products, for a screen that points at them (offers name their product). */
  readonly ids?: readonly string[] | undefined;
  /** The id the previous page ended with. */
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface ProductPage {
  readonly products: readonly Product[];
  /** The cursor of the next page, or null on the last one. */
  readonly nextCursor: string | null;
}

export interface NewProductImage {
  readonly storageKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly createdBy: string;
}

export interface ProductsRepository {
  /** Deleted products too: admin screens show them. */
  find(id: string): Promise<Product | undefined>;
  /** The product that has, or once had, this slug in this language, and whether it is its current one. */
  findBySlug(
    languageCode: string,
    slug: string,
  ): Promise<{ readonly product: Product; readonly current: boolean } | undefined>;
  /** A live product with this barcode. */
  findByBarcode(barcode: string): Promise<ProductRecord | undefined>;
  /** The product that had this barcode before it was merged into another, if any: the import follows it to the survivor. */
  findMergedByBarcode(barcode: string): Promise<ProductRecord | undefined>;
  /** Newest first, with every list. */
  list(filter: ProductListFilter): Promise<ProductPage>;
  /** Undefined when a live product already has the barcode. */
  insert(record: NewProductRecord, now: Date): Promise<ProductRecord | undefined>;
  /** Applies `changes` and bumps the version when it still is `expectedVersion`; undefined when it moved on. 409 `catalog.barcode_taken` when the barcode is another live product's. */
  update(
    id: string,
    changes: ProductRecordChanges,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<ProductRecord | undefined>;
  /** True when the slug now belongs to the product, new or already its own; false when another product has it. */
  reserveSlug(productId: string, languageCode: string, slug: string): Promise<boolean>;
  upsertTranslation(productId: string, translation: ProductTranslation): Promise<void>;
  setSpecies(productId: string, codes: readonly string[]): Promise<void>;
  setIngredients(productId: string, ingredients: readonly ProductIngredient[]): Promise<void>;
  /** Appended after the product's other images. */
  insertImage(productId: string, image: NewProductImage): Promise<ProductImage>;
  /** The removed image, or undefined when the product has no such image. */
  deleteImage(productId: string, imageId: string): Promise<ProductImage | undefined>;
  /** Positions follow the order of `imageIds`. */
  reorderImages(productId: string, imageIds: readonly string[]): Promise<void>;
  /** Live products that point at the term: its category, brand, manufacturer, pack unit, species or ingredient. */
  countByTerm(term: TermRecord): Promise<number>;
  /** Every slug the product ever had now belongs to `toProductId`; returns how many moved. */
  moveSlugs(fromProductId: string, toProductId: string): Promise<number>;
  /** All of the product's translation rows; the slug rows stay. */
  deleteTranslations(productId: string): Promise<void>;
  /** These images now belong to `toProductId`, after its own, in the order given. */
  moveImages(
    imageIds: readonly string[],
    toProductId: string,
    firstPosition: number,
  ): Promise<void>;
  /** Which of these storage keys are attached to some product already. */
  attachedImageKeys(keys: readonly string[]): Promise<ReadonlySet<string>>;
}
export const PRODUCTS_REPOSITORY = Symbol('ProductsRepository');

export interface DuplicateFilter {
  /** Pairs with this product on either side; every pair when left out. */
  readonly productId?: string | undefined;
  /** Pairs scoring below this are left out. */
  readonly minScore: number;
  readonly offset: number;
  readonly limit: number;
}

/** What the database measured about two live products; `scorePair` turns it into a score. */
export interface DuplicatePair extends PairSignals {
  readonly productId: string;
  readonly otherId: string;
}

export interface DuplicatePage {
  readonly pairs: readonly DuplicatePair[];
  /** Pairs over the threshold in all, for the page count. */
  readonly total: number;
}

export interface SimilarProduct {
  readonly productId: string;
  readonly languageCode: string;
  readonly name: string;
  /** Trigram similarity to the name asked about, 0 to 1. */
  readonly similarity: number;
}

export interface DuplicatesRepository {
  /** Candidate pairs by score, best first; dismissed pairs are left out. */
  findPairs(filter: DuplicateFilter): Promise<DuplicatePage>;
  /** Live products whose name in the language is this close to `name`, closest first. */
  findSimilarNames(
    languageCode: string,
    name: string,
    minSimilarity: number,
    limit: number,
  ): Promise<readonly SimilarProduct[]>;
  /** The dismissal's id, and whether this call created it. */
  dismiss(
    productId: string,
    otherId: string,
    dismissedBy: string,
  ): Promise<{ readonly id: string; readonly created: boolean }>;
  /** The removed dismissal's id, or undefined when the pair was not dismissed. */
  restore(productId: string, otherId: string): Promise<string | undefined>;
}
export const DUPLICATES_REPOSITORY = Symbol('DuplicatesRepository');

export interface NewProductRequest {
  readonly sellerId: string;
  readonly requestedBy: string;
  readonly productName: string;
  readonly nameLanguage: string;
  readonly brandText: string | null;
  readonly barcode: string | null;
  readonly packText: string | null;
  readonly categoryId: string | null;
  readonly details: string | null;
  readonly detailsLanguage: string | null;
  readonly imageKeys: readonly string[];
}

export interface ProductRequestDecision {
  readonly status: Exclude<ProductRequestStatus, 'open'>;
  readonly productId?: string | undefined;
  readonly reason?: string | undefined;
  /** The staff member; left out when the seller withdraws. */
  readonly decidedBy?: string | undefined;
}

export interface ProductRequestFilter {
  readonly sellerId?: string | undefined;
  readonly status?: ProductRequestStatus | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface ProductRequestsRepository {
  insert(request: NewProductRequest, now: Date): Promise<ProductRequest>;
  find(id: string): Promise<ProductRequest | undefined>;
  /** Newest first, one more than `limit` when there is a next page. */
  list(filter: ProductRequestFilter): Promise<readonly ProductRequest[]>;
  /** Closes the request when it is still open at `expectedVersion`; undefined when it moved on. */
  decide(
    id: string,
    decision: ProductRequestDecision,
    expectedVersion: number,
    now: Date,
  ): Promise<ProductRequest | undefined>;
}
export const PRODUCT_REQUESTS_REPOSITORY = Symbol('ProductRequestsRepository');

export const IMAGE_FETCH_STATUSES = ['queued', 'done', 'failed'] as const;
export type ImageFetchStatus = (typeof IMAGE_FETCH_STATUSES)[number];

/** A picture named by address in a products file, fetched by the worker after the import. */
export interface ImageFetch {
  readonly id: string;
  readonly productId: string;
  readonly sourceUrl: string;
  readonly position: number;
  readonly status: ImageFetchStatus;
  readonly storageKey: string | null;
  readonly failure: string | null;
  readonly requestedBy: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
}

export interface NewImageFetch {
  readonly productId: string;
  readonly sourceUrl: string;
  readonly position: number;
  readonly requestedBy: string;
}

export interface ImageFetchFilter {
  readonly productId?: string | undefined;
  readonly status?: ImageFetchStatus | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export type ImageFetchOutcome =
  | { readonly status: 'done'; readonly storageKey: string }
  | { readonly status: 'failed'; readonly failure: string };

export interface ImageFetchesRepository {
  insert(fetches: readonly NewImageFetch[]): Promise<readonly ImageFetch[]>;
  find(ids: readonly string[]): Promise<readonly ImageFetch[]>;
  /** Newest first, one more than `limit` when there is a next page. */
  list(filter: ImageFetchFilter): Promise<readonly ImageFetch[]>;
  /** Records the outcome once; a row no longer queued is left as it is. */
  finish(id: string, outcome: ImageFetchOutcome, now: Date): Promise<boolean>;
}
export const IMAGE_FETCHES_REPOSITORY = Symbol('ImageFetchesRepository');

/** The worker's queue for fetching images, behind a port: the import enqueues after its commit. */
export interface ImageFetchQueue {
  enqueue(fetchIds: readonly string[]): Promise<void>;
}
export const IMAGE_FETCH_QUEUE = Symbol('ImageFetchQueue');

export interface FetchedImage {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

/** Fetches a picture from another site, refusing private networks; throws `ImageFetchError`. */
export interface ImageFetcher {
  fetch(url: string): Promise<FetchedImage>;
}
export const IMAGE_FETCHER = Symbol('ImageFetcher');

/** Sellers' ownership check, behind a port: who may ask for a product on a seller's behalf. */
export interface SellerAccessPort {
  require(principal: Principal, sellerId: string): Promise<unknown>;
}
export const SELLER_ACCESS = Symbol('SellerAccess');

/** Sellers' directory, behind a port: the store names staff see on product requests. */
export interface SellerNames {
  findMany(
    sellerIds: readonly string[],
  ): Promise<readonly { readonly id: string; readonly name: string }[]>;
}
export const SELLER_NAMES = Symbol('SellerNames');

/** The uploads bucket, behind a port: the CSV file staff uploaded for an import, read back whole. */
export interface ImportFiles {
  /** Undefined when no object has the key; 422 `uploads.too_large` over `maxBytes`. */
  read(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
}
export const IMPORT_FILES = Symbol('ImportFiles');
