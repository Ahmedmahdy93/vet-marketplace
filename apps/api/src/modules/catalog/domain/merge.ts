import { DomainError } from '@vet/contracts';
import { diffFlat, type FlatDiff } from '../../../shared/events/flat-diff.js';
import {
  flattenProduct,
  MAX_PRODUCT_IMAGES,
  type Product,
  type ProductIngredient,
  type ProductTranslation,
} from './product.js';

/**
 * Merging a duplicate into the product that stays (spec, "Admin and operations": merge
 * duplicates). The survivor keeps everything it has; it takes from the duplicate only what it
 * lacks: a barcode, a brand, a manufacturer, a pack size, a description, a whole language, species,
 * ingredients and images up to the cap. The duplicate's slugs all move to the survivor, so every
 * address it ever had redirects there, and the duplicate ends deleted with `mergedIntoId` set.
 */

/** The row fields the survivor takes over: only the ones it had empty. */
export interface MergeFill {
  readonly barcode?: string;
  readonly brandId?: string;
  readonly manufacturerId?: string;
  readonly packQuantity?: number;
  readonly packUnitCode?: string;
}

export interface MergePlan {
  readonly fill: MergeFill;
  /** Rows to write on the survivor: the duplicate's languages it lacked, whole, and its own rows with a description filled in. */
  readonly translations: readonly ProductTranslation[];
  /** The survivor's species after the merge, when the union adds any. */
  readonly speciesCodes: readonly string[] | undefined;
  /** The survivor's ingredients after the merge, when the duplicate adds any. */
  readonly ingredients: readonly ProductIngredient[] | undefined;
  /** The duplicate's images to move, in display order, as many as the cap leaves room for. */
  readonly imageIds: readonly string[];
}

/** 422 when the two are one product, 409 when keeping the draft would take a published product off the storefront. */
export function assertMergeable(survivor: Product, duplicate: Product): void {
  if (survivor.id === duplicate.id) throw new DomainError('catalog.merge_same_product');
  if (duplicate.status === 'published' && survivor.status !== 'published') {
    throw new DomainError('catalog.merge_target_draft');
  }
}

export function planMerge(survivor: Product, duplicate: Product): MergePlan {
  const fill: {
    -readonly [Key in keyof MergeFill]: MergeFill[Key];
  } = {};
  if (survivor.barcode === null && duplicate.barcode !== null) fill.barcode = duplicate.barcode;
  if (survivor.brandId === null && duplicate.brandId !== null) fill.brandId = duplicate.brandId;
  if (survivor.manufacturerId === null && duplicate.manufacturerId !== null) {
    fill.manufacturerId = duplicate.manufacturerId;
  }
  if (
    survivor.packQuantity === null &&
    survivor.packUnitCode === null &&
    duplicate.packQuantity !== null &&
    duplicate.packUnitCode !== null
  ) {
    fill.packQuantity = duplicate.packQuantity;
    fill.packUnitCode = duplicate.packUnitCode;
  }

  const translations: ProductTranslation[] = [];
  for (const theirs of duplicate.translations) {
    const mine = survivor.translations.find((row) => row.languageCode === theirs.languageCode);
    if (mine === undefined) {
      translations.push(theirs);
    } else if (mine.description === null && theirs.description !== null) {
      translations.push({ ...mine, description: theirs.description });
    }
  }

  const species = [...survivor.speciesCodes];
  for (const code of duplicate.speciesCodes) if (!species.includes(code)) species.push(code);
  const ingredients = [...survivor.ingredients];
  for (const item of duplicate.ingredients) {
    if (!ingredients.some((mine) => mine.ingredientId === item.ingredientId)) {
      ingredients.push(item);
    }
  }
  const room = Math.max(0, MAX_PRODUCT_IMAGES - survivor.images.length);
  const imageIds = [...duplicate.images]
    .sort((a, b) => a.position - b.position)
    .slice(0, room)
    .map((image) => image.id);

  return {
    fill,
    translations,
    speciesCodes: species.length === survivor.speciesCodes.length ? undefined : species,
    ingredients: ingredients.length === survivor.ingredients.length ? undefined : ingredients,
    imageIds,
  };
}

/** What the audit log records for the duplicate: its fields before, and after only the deletion and where it went. */
export function mergedProductDiff(before: Product, after: Product): FlatDiff {
  return diffFlat(
    { ...flattenProduct(before), deletedAt: null, mergedIntoId: null },
    {
      ...flattenProduct(after),
      deletedAt: after.deletedAt?.toISOString() ?? null,
      mergedIntoId: after.mergedIntoId,
    },
  );
}

/** What the audit log records for the survivor: what it took over, and which product it came from. */
export function survivorDiff(before: Product, after: Product, duplicateId: string): FlatDiff {
  return diffFlat(
    { ...flattenProduct(before), mergedFrom: null },
    { ...flattenProduct(after), mergedFrom: duplicateId },
  );
}
