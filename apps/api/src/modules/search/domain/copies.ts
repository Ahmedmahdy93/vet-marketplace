import { Money } from '@vet/money';
import { z } from 'zod';

/** The kinds of catalog terms a document names, as `catalog.CatalogTermUpdated` spells them. */
export const TERM_KINDS = [
  'category',
  'brand',
  'manufacturer',
  'species',
  'active_ingredient',
  'pack_unit',
] as const;
export type TermKind = (typeof TERM_KINDS)[number];

export function isTermKind(value: string): value is TermKind {
  return (TERM_KINDS as readonly string[]).includes(value);
}

export const PRODUCT_STATUSES = ['draft', 'published'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export interface TermText {
  readonly languageCode: string;
  readonly name: string;
  readonly slug: string | null;
}

/** What Search keeps of a catalog term, from `catalog.CatalogTermUpdated` or the rebuild. */
export interface TermCopy {
  readonly termId: string;
  readonly kind: TermKind;
  readonly code: string | null;
  readonly parentId: string | null;
  readonly position: number | null;
  readonly deleted: boolean;
  /** The term's version at the event: the sequence rule applies a copy only when it is higher than the one held. */
  readonly sequenceNumber: number;
  readonly translations: readonly TermText[];
}

export interface ProductText {
  readonly languageCode: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
}

/** What Search keeps of a product, from `catalog.ProductUpdated`/`ProductPublished` or the rebuild. */
export interface ProductCopy {
  readonly productId: string;
  readonly status: ProductStatus;
  readonly deleted: boolean;
  readonly categoryId: string;
  readonly brandId: string | null;
  readonly manufacturerId: string | null;
  readonly barcode: string | null;
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  readonly dispensingClass: string;
  readonly storageClass: string;
  /** The storage key of the main image, if any. */
  readonly imageKey: string | null;
  readonly publishedAt: Date | null;
  readonly sequenceNumber: number;
  readonly translations: readonly ProductText[];
  readonly speciesCodes: readonly string[];
  /** In pack order. */
  readonly ingredientIds: readonly string[];
}

/** What Search keeps of an offer, from `offers.OfferChanged` or the rebuild. */
export interface OfferCopy {
  readonly offerId: string;
  readonly productId: string;
  /** Whether the offer passes Offers' `canSell()` anywhere: offer and seller active. */
  readonly sellable: boolean;
  readonly inStock: boolean;
  readonly unitPrice: Money;
  readonly sellerScore: number;
  /** The governorates where the offer passes; empty when it is not sellable. */
  readonly regionCodes: readonly string[];
  readonly sequenceNumber: number;
}

/** A document can be built only once the product is live. */
export function isLive(product: ProductCopy): boolean {
  return product.status === 'published' && !product.deleted;
}

const TermEventPayload = z.object({
  kind: z.string(),
  termId: z.uuid(),
  code: z.string().nullable(),
  parentId: z.uuid().nullable(),
  position: z.number().int().nullable(),
  deleted: z.boolean(),
  translations: z.record(
    z.string(),
    z.object({ name: z.string(), slug: z.string().nullable().optional() }),
  ),
});

const ProductEventPayload = z.object({
  productId: z.uuid(),
  status: z.enum(PRODUCT_STATUSES),
  deleted: z.boolean(),
  categoryId: z.uuid(),
  brandId: z.uuid().nullable(),
  manufacturerId: z.uuid().nullable(),
  barcode: z.string().nullable(),
  packQuantity: z.number().int().nullable(),
  packUnitCode: z.string().nullable(),
  dispensingClass: z.string(),
  storageClass: z.string(),
  speciesCodes: z.array(z.string()),
  ingredients: z.array(z.object({ ingredientId: z.uuid() })),
  images: z.array(z.string()),
  publishedAt: z.string().nullable(),
  translations: z.record(
    z.string(),
    z.object({ name: z.string(), slug: z.string(), description: z.string().nullable() }),
  ),
});

const OfferEventPayload = z.object({
  offerId: z.uuid(),
  productId: z.uuid(),
  sellable: z.boolean(),
  inStock: z.boolean(),
  unitPrice: z.string(),
  regionCodes: z.array(z.string()),
  seller: z.object({ score: z.number().int() }).nullable(),
});

/** The copy a `catalog.CatalogTermUpdated` payload describes; undefined when it is not one. */
export function termCopyFromEvent(
  payload: Record<string, unknown>,
  sequenceNumber: number,
): TermCopy | undefined {
  const parsed = TermEventPayload.safeParse(payload);
  if (!parsed.success || !isTermKind(parsed.data.kind) || sequenceNumber < 1) return undefined;
  const { kind, termId, code, parentId, position, deleted, translations } = parsed.data;
  return {
    termId,
    kind,
    code,
    parentId,
    position,
    deleted,
    sequenceNumber,
    translations: Object.entries(translations).map(([languageCode, text]) => ({
      languageCode,
      name: text.name,
      slug: text.slug ?? null,
    })),
  };
}

/** The copy a `catalog.ProductUpdated` or `ProductPublished` payload describes; undefined when it is not one. */
export function productCopyFromEvent(
  payload: Record<string, unknown>,
  sequenceNumber: number,
): ProductCopy | undefined {
  const parsed = ProductEventPayload.safeParse(payload);
  if (!parsed.success || sequenceNumber < 1) return undefined;
  const data = parsed.data;
  const publishedAt = data.publishedAt === null ? null : new Date(data.publishedAt);
  if (publishedAt !== null && Number.isNaN(publishedAt.getTime())) return undefined;
  return {
    productId: data.productId,
    status: data.status,
    deleted: data.deleted,
    categoryId: data.categoryId,
    brandId: data.brandId,
    manufacturerId: data.manufacturerId,
    barcode: data.barcode,
    packQuantity: data.packQuantity,
    packUnitCode: data.packUnitCode,
    dispensingClass: data.dispensingClass,
    storageClass: data.storageClass,
    imageKey: data.images[0] ?? null,
    publishedAt,
    sequenceNumber,
    translations: Object.entries(data.translations).map(([languageCode, text]) => ({
      languageCode,
      name: text.name,
      slug: text.slug,
      description: text.description,
    })),
    speciesCodes: [...new Set(data.speciesCodes)],
    ingredientIds: [...new Set(data.ingredients.map((item) => item.ingredientId))],
  };
}

/** The copy an `offers.OfferChanged` payload describes; undefined when it is not one. */
export function offerCopyFromEvent(
  payload: Record<string, unknown>,
  sequenceNumber: number,
): OfferCopy | undefined {
  const parsed = OfferEventPayload.safeParse(payload);
  if (!parsed.success || sequenceNumber < 1) return undefined;
  const data = parsed.data;
  let unitPrice: Money;
  try {
    unitPrice = Money.of(data.unitPrice);
  } catch {
    return undefined;
  }
  if (!unitPrice.gt(Money.zero())) return undefined;
  const sellable = data.sellable && data.regionCodes.length > 0;
  return {
    offerId: data.offerId,
    productId: data.productId,
    sellable,
    inStock: data.inStock,
    unitPrice,
    sellerScore: Math.min(100, Math.max(0, data.seller?.score ?? 50)),
    regionCodes: sellable ? [...new Set(data.regionCodes)].sort() : [],
    sequenceNumber,
  };
}
