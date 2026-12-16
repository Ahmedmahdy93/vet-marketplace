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

/** The uploads bucket, behind a port: product images are objects the browser uploaded there. */
export interface ImageStorage {
  head(
    key: string,
  ): Promise<{ readonly contentType: string | undefined; readonly sizeBytes: number } | undefined>;
  delete(key: string): Promise<void>;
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
}
export const PRODUCTS_REPOSITORY = Symbol('ProductsRepository');

/** The uploads bucket, behind a port: the CSV file staff uploaded for an import, read back whole. */
export interface ImportFiles {
  /** Undefined when no object has the key; 422 `uploads.too_large` over `maxBytes`. */
  read(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
}
export const IMPORT_FILES = Symbol('ImportFiles');
