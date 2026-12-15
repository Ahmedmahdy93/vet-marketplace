import type { DomainErrorItem } from '@vet/contracts';
import { diffFlat, type Flat, type FlatDiff } from '../../../shared/events/flat-diff.js';
import { missingLanguages } from './languages.js';

/**
 * A product (see "Core tables", "Multilingual data" and "Regulated products" in the architecture
 * doc): the shared page that every seller's offers attach to, owned by the platform. Staff
 * describe it in every language, tag it with species and active ingredients, give it images,
 * and publish it once its name, address and description exist in every required language and
 * it has a pack size. Regulated items carry their classes now so a later release can enable
 * them behind buyer verification.
 */
export const DISPENSING_CLASSES = ['otc', 'prescription', 'controlled'] as const;
export type DispensingClass = (typeof DISPENSING_CLASSES)[number];

export const STORAGE_CLASSES = ['ambient', 'chilled', 'frozen'] as const;
export type StorageClass = (typeof STORAGE_CLASSES)[number];

export const PRODUCT_STATUSES = ['draft', 'published'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** A GTIN: 8, 12, 13 or 14 digits. */
export const BARCODE_PATTERN = /^[0-9]{8,14}$/;
export const MAX_PRODUCT_IMAGES = 8;
export const MAX_PRODUCT_NAME_LENGTH = 200;
export const MAX_PRODUCT_DESCRIPTION_LENGTH = 5000;
export const MAX_STRENGTH_LENGTH = 80;

export function isDispensingClass(value: string): value is DispensingClass {
  return (DISPENSING_CLASSES as readonly string[]).includes(value);
}

export function isStorageClass(value: string): value is StorageClass {
  return (STORAGE_CLASSES as readonly string[]).includes(value);
}

export function isProductStatus(value: string): value is ProductStatus {
  return (PRODUCT_STATUSES as readonly string[]).includes(value);
}

export interface ProductTranslation {
  readonly languageCode: string;
  readonly name: string;
  readonly description: string | null;
  /** The current address in this language; `product_slugs` keeps the old ones. */
  readonly slug: string;
}

export interface ProductIngredient {
  readonly ingredientId: string;
  /** As printed on the pack, such as `200 mg` or `10%`. */
  readonly strength: string | null;
}

export interface ProductImage {
  readonly id: string;
  /** The object's key in the uploads bucket. */
  readonly storageKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  /** Display order; the first image is the main one. */
  readonly position: number;
  readonly createdAt: Date;
}

/** A product without its lists: the row of `catalog.products`. */
export interface ProductRecord {
  readonly id: string;
  readonly categoryId: string;
  readonly brandId: string | null;
  readonly manufacturerId: string | null;
  readonly barcode: string | null;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  readonly dispensingClass: DispensingClass;
  readonly storageClass: StorageClass;
  /** A Platform tax category code. */
  readonly taxCategory: string;
  readonly status: ProductStatus;
  /** When it last went live; stays after an unpublish. */
  readonly publishedAt: Date | null;
  /** Grows with every change; numbers the product's events and is the optimistic lock. */
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly updatedBy: string | null;
  readonly deletedAt: Date | null;
  /** The product this one was merged into; set only on a deleted product. Its slugs now belong to that product. */
  readonly mergedIntoId: string | null;
}

export interface Product extends ProductRecord {
  readonly translations: readonly ProductTranslation[];
  readonly speciesCodes: readonly string[];
  /** In pack order. */
  readonly ingredients: readonly ProductIngredient[];
  /** By position. */
  readonly images: readonly ProductImage[];
}

export function missingProductLanguages(product: Product, required: readonly string[]): string[] {
  return missingLanguages(product.translations, required);
}

function gap(pointer: string): DomainErrorItem {
  return { pointer, code: 'validation.required' };
}

/**
 * What a publish still needs (architecture doc, "Multilingual data": name, slug and description
 * in every required language; the spec's pack size), one entry per missing field as the
 * problem details of 422 `catalog.publish_incomplete` list them. A translation always has a
 * slug, so a missing language counts as its name and description.
 */
export function publishGaps(product: Product, required: readonly string[]): DomainErrorItem[] {
  const gaps: DomainErrorItem[] = [];
  for (const language of required) {
    const translation = product.translations.find((row) => row.languageCode === language);
    if (translation === undefined) {
      gaps.push(
        gap(`/translations/${language}/name`),
        gap(`/translations/${language}/description`),
      );
    } else if (translation.description === null) {
      gaps.push(gap(`/translations/${language}/description`));
    }
  }
  if (product.packQuantity === null) gaps.push(gap('/packQuantity'));
  if (product.packUnitCode === null) gaps.push(gap('/packUnitCode'));
  return gaps;
}

/** Every field of the product as one flat map, for the audit log's before and after. */
export function flattenProduct(product: Product): Flat {
  const flat: Flat = {
    categoryId: product.categoryId,
    brandId: product.brandId,
    manufacturerId: product.manufacturerId,
    barcode: product.barcode,
    packQuantity: product.packQuantity,
    packUnitCode: product.packUnitCode,
    dispensingClass: product.dispensingClass,
    storageClass: product.storageClass,
    taxCategory: product.taxCategory,
    status: product.status,
    speciesCodes: [...product.speciesCodes].sort().join(','),
    ingredients: product.ingredients
      .map((item) =>
        item.strength === null ? item.ingredientId : `${item.ingredientId} ${item.strength}`,
      )
      .join('; '),
    images: product.images.map((image) => image.storageKey).join(','),
  };
  for (const translation of [...product.translations].sort((a, b) =>
    a.languageCode.localeCompare(b.languageCode),
  )) {
    const prefix = `translations.${translation.languageCode}`;
    flat[`${prefix}.name`] = translation.name;
    flat[`${prefix}.description`] = translation.description;
    flat[`${prefix}.slug`] = translation.slug;
  }
  return flat;
}

export type ProductDiff = FlatDiff;

/** What changed between two states of a product, as the audit log records it. */
export function diffProducts(before: Product, after: Product): ProductDiff {
  return diffFlat(flattenProduct(before), flattenProduct(after));
}

/**
 * The payload of `catalog.ProductUpdated` and `catalog.ProductPublished`: the product with its
 * text in every language, for Search, Offers and Analytics. Ids, codes and product text only.
 */
export function productEventPayload(product: Product, deleted: boolean): Record<string, unknown> {
  const translations: Record<string, { name: string; slug: string; description: string | null }> =
    {};
  for (const translation of product.translations) {
    translations[translation.languageCode] = {
      name: translation.name,
      slug: translation.slug,
      description: translation.description,
    };
  }
  return {
    productId: product.id,
    status: product.status,
    deleted,
    categoryId: product.categoryId,
    brandId: product.brandId,
    manufacturerId: product.manufacturerId,
    barcode: product.barcode,
    packQuantity: product.packQuantity,
    packUnitCode: product.packUnitCode,
    dispensingClass: product.dispensingClass,
    storageClass: product.storageClass,
    taxCategory: product.taxCategory,
    speciesCodes: [...product.speciesCodes],
    ingredients: product.ingredients.map((item) => ({
      ingredientId: item.ingredientId,
      strength: item.strength,
    })),
    images: product.images.map((image) => image.storageKey),
    publishedAt: product.publishedAt?.toISOString() ?? null,
    mergedIntoId: product.mergedIntoId,
    translations,
  };
}
