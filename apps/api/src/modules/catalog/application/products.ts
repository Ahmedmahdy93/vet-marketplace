import { DomainError, type DomainErrorItem } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  diffProducts,
  type DispensingClass,
  flattenProduct,
  MAX_PRODUCT_IMAGES,
  type Product,
  type ProductDiff,
  productEventPayload,
  type ProductIngredient,
  type ProductRecord,
  type ProductTranslation,
  publishGaps,
  type StorageClass,
} from '../domain/product.js';
import { assertMergeable, mergedProductDiff, planMerge, survivorDiff } from '../domain/merge.js';
import { isValidSlug, slugify } from '../domain/slug.js';
import type {
  EventPublisher,
  ImageStorage,
  LanguageDirectory,
  NewProductImage,
  ProductListFilter,
  ProductPage,
  ProductRecordChanges,
  ProductsRepository,
  TaxCategoryDirectory,
  TermsRepository,
} from './ports.js';
import { reserveFreeSlug } from './slugs.js';

export const PRODUCT_UPDATED_EVENT = 'catalog.ProductUpdated';
export const PRODUCT_PUBLISHED_EVENT = 'catalog.ProductPublished';
/** The duplicate's last event: deleted, with `mergedIntoId` naming the product that stays. */
export const PRODUCT_MERGED_EVENT = 'catalog.ProductMerged';
const AGGREGATE_TYPE = 'product';
const ENTITY_TYPE = 'catalog.product';
/** How many merges `follow` walks: a product merged into one merged into another, and so on. */
const MAX_MERGE_HOPS = 10;

type AuditAction = 'created' | 'updated' | 'published' | 'unpublished' | 'deleted' | 'merged';

/** An image whose object is known to exist: what `attachImage` takes once `head()` was called. */
export type KnownImage = Omit<NewProductImage, 'createdBy'>;

export interface MergeResult {
  /** The product that stays, with what it took over. */
  readonly product: Product;
  /** The duplicate: deleted, pointing at the product. */
  readonly merged: Product;
}

export interface ProductTranslationInput {
  readonly name: string;
  /** Null clears it; left out keeps it. */
  readonly description?: string | null | undefined;
  /** Given: must be free in this language. Left out: made from the name when the row is new, kept when it exists. */
  readonly slug?: string | undefined;
}

export interface ProductIngredientInput {
  readonly ingredientId: string;
  readonly strength?: string | null | undefined;
}

/** The fields of a product a client may set; every one optional, so one shape serves creates and changes. */
export interface ProductFields {
  readonly categoryId?: string | undefined;
  readonly brandId?: string | null | undefined;
  readonly manufacturerId?: string | null | undefined;
  readonly barcode?: string | null | undefined;
  readonly packQuantity?: number | null | undefined;
  readonly packUnitCode?: string | null | undefined;
  readonly dispensingClass?: DispensingClass | undefined;
  readonly storageClass?: StorageClass | undefined;
  readonly taxCategory?: string | undefined;
  /** Replaces the list when given. */
  readonly speciesCodes?: readonly string[] | undefined;
  /** Replaces the list when given, in pack order. */
  readonly ingredients?: readonly ProductIngredientInput[] | undefined;
  /** Languages named here are written; the others keep their rows. */
  readonly translations?: Readonly<Record<string, ProductTranslationInput>> | undefined;
}

export interface NewProductInput extends ProductFields {
  readonly categoryId: string;
  readonly translations: Readonly<Record<string, ProductTranslationInput>>;
}

export type ProductChanges = ProductFields;

export interface PublicProductFilter {
  /** A category: its own products and, for a top-level one, those of its sub-categories. */
  readonly categoryId?: string | undefined;
  readonly brandId?: string | undefined;
  readonly speciesCode?: string | undefined;
  /** Only these products, for a screen that points at them (such as a seller's offers). */
  readonly ids?: readonly string[] | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

function unknownReference(field: string, pointer: string, value: string): never {
  const params = { field, value };
  throw new DomainError('catalog.unknown_reference', params, [
    { pointer, code: 'catalog.unknown_reference', params },
  ]);
}

function invalidFields(items: readonly DomainErrorItem[]): never {
  throw new DomainError('common.validation_failed', { count: items.length }, items);
}

function normalizeBarcode(barcode: string | null | undefined): string | null | undefined {
  if (barcode === undefined) return undefined;
  const trimmed = barcode?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function normalizeIngredients(inputs: readonly ProductIngredientInput[]): ProductIngredient[] {
  const seen = new Set<string>();
  const ingredients: ProductIngredient[] = [];
  for (const input of inputs) {
    if (seen.has(input.ingredientId)) continue;
    seen.add(input.ingredientId);
    const strength = input.strength?.trim() ?? '';
    ingredients.push({
      ingredientId: input.ingredientId,
      strength: strength === '' ? null : strength,
    });
  }
  return ingredients;
}

/** The row changes a client's fields ask for, leaving out what it did not name. */
function recordChangesOf(fields: ProductFields): ProductRecordChanges {
  const changes: ProductRecordChanges = {
    ...(fields.categoryId !== undefined ? { categoryId: fields.categoryId } : {}),
    ...(fields.brandId !== undefined ? { brandId: fields.brandId } : {}),
    ...(fields.manufacturerId !== undefined ? { manufacturerId: fields.manufacturerId } : {}),
    ...(fields.packQuantity !== undefined ? { packQuantity: fields.packQuantity } : {}),
    ...(fields.packUnitCode !== undefined ? { packUnitCode: fields.packUnitCode } : {}),
    ...(fields.dispensingClass !== undefined ? { dispensingClass: fields.dispensingClass } : {}),
    ...(fields.storageClass !== undefined ? { storageClass: fields.storageClass } : {}),
    ...(fields.taxCategory !== undefined ? { taxCategory: fields.taxCategory } : {}),
  };
  const barcode = normalizeBarcode(fields.barcode);
  return barcode === undefined ? changes : { ...changes, barcode };
}

/**
 * The catalog's products (see "Admin editing" and "Multilingual data" in the architecture doc).
 * Staff create and edit them with all languages at once; a save writes the product, its
 * translations, lists and any new slug in one transaction and publishes
 * `catalog.ProductUpdated` (the text in every language, for Search, Offers and Analytics) with
 * `catalog.AuditRecorded`. Publishing checks the required languages and the pack size and
 * publishes `catalog.ProductPublished`; a live product cannot lose what publishing needed.
 * Buyers read published products by the slug of their language, falling back by whole row.
 */
export class CatalogProducts {
  constructor(
    private readonly products: ProductsRepository,
    private readonly terms: TermsRepository,
    private readonly languages: LanguageDirectory,
    private readonly taxCategories: TaxCategoryDirectory,
    private readonly images: ImageStorage,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** The editor's list: every status, deleted ones on request. */
  list(filter: ProductListFilter): Promise<ProductPage> {
    return this.products.list(filter);
  }

  /** Published products for buyers, newest first. */
  async listPublished(filter: PublicProductFilter): Promise<ProductPage> {
    let categoryIds: string[] | undefined;
    if (filter.categoryId !== undefined) {
      const children = await this.terms.list('category', {
        includeDeleted: false,
        parentId: filter.categoryId,
      });
      categoryIds = [filter.categoryId, ...children.map((child) => child.id)];
    }
    return this.products.list({
      includeDeleted: false,
      status: 'published',
      categoryIds,
      brandId: filter.brandId,
      speciesCode: filter.speciesCode,
      ids: filter.ids,
      cursor: filter.cursor,
      limit: filter.limit,
    });
  }

  /** 404 `common.not_found` for an unknown id; a deleted product is returned, with `deletedAt`. */
  async get(id: string): Promise<Product> {
    const product = await this.products.find(id);
    if (product === undefined) throw new DomainError('common.not_found');
    return product;
  }

  /**
   * The product an id or a barcode now stands for: the product itself while it is live, else the
   * one it was merged into, followed to the end. Undefined when nothing is known under it, or
   * the chain ends in a product that was deleted without a merge. `viaMerge` says the caller
   * reached it through a merge, so a barcode of the old product must not replace the survivor's.
   */
  async follow(
    reference: { readonly id: string } | { readonly barcode: string },
  ): Promise<{ readonly product: Product; readonly viaMerge: boolean } | undefined> {
    let record: ProductRecord | undefined;
    if ('id' in reference) {
      record = await this.products.find(reference.id);
    } else {
      record =
        (await this.products.findByBarcode(reference.barcode)) ??
        (await this.products.findMergedByBarcode(reference.barcode));
    }
    let hops = 0;
    while (record?.mergedIntoId != null && hops < MAX_MERGE_HOPS) {
      record = await this.products.find(record.mergedIntoId);
      hops += 1;
    }
    if (record?.deletedAt !== null) return undefined;
    const product = await this.products.find(record.id);
    return product === undefined ? undefined : { product, viaMerge: hops > 0 };
  }

  /**
   * The published product that has, or once had, `slug` in `languageCode`, and whether that is
   * still its address: the public page redirects to the current one when it is not.
   */
  async findPublished(
    languageCode: string,
    slug: string,
  ): Promise<{ readonly product: Product; readonly current: boolean } | undefined> {
    const found = await this.products.findBySlug(languageCode, slug);
    if (found === undefined) return undefined;
    const { product } = found;
    if (product.deletedAt !== null || product.status !== 'published') return undefined;
    return found;
  }

  async create(
    input: NewProductInput,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    if (Object.keys(input.translations).length === 0) {
      throw new DomainError('catalog.translation_required');
    }
    await this.assertLanguagesKnown(Object.keys(input.translations));
    await this.assertReferences(input);
    const record = {
      categoryId: input.categoryId,
      brandId: input.brandId ?? null,
      manufacturerId: input.manufacturerId ?? null,
      barcode: normalizeBarcode(input.barcode) ?? null,
      packQuantity: input.packQuantity ?? null,
      packUnitCode: input.packUnitCode ?? null,
      dispensingClass: input.dispensingClass ?? 'otc',
      storageClass: input.storageClass ?? 'ambient',
      taxCategory: input.taxCategory ?? 'standard',
      updatedBy: actorUserId,
    } as const;
    assertPackComplete(record.packQuantity, record.packUnitCode);
    return this.uow.run(async () => {
      if (record.barcode !== null) await this.assertBarcodeFree(record.barcode, null);
      const inserted = await this.products.insert(record, now);
      if (inserted === undefined) {
        throw new DomainError('catalog.barcode_taken', { barcode: record.barcode ?? '' });
      }
      await this.writeTranslations(inserted.id, [], input.translations);
      if (input.speciesCodes !== undefined) {
        await this.products.setSpecies(inserted.id, [...new Set(input.speciesCodes)]);
      }
      if (input.ingredients !== undefined) {
        await this.products.setIngredients(inserted.id, normalizeIngredients(input.ingredients));
      }
      const product = await this.get(inserted.id);
      await this.publish(product, PRODUCT_UPDATED_EVENT, 'created', {
        changedFields: Object.keys(flattenProduct(product)),
        before: {},
        after: flattenProduct(product),
      });
      return product;
    });
  }

  /**
   * Applies `changes` on top of the version the client read (409 `common.version_conflict` when
   * it moved on). A change that alters nothing keeps the version and records nothing. A
   * published product must still be publishable afterwards (422 `catalog.publish_incomplete`).
   */
  async update(
    id: string,
    changes: ProductChanges,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    await this.assertLanguagesKnown(Object.keys(changes.translations ?? {}));
    await this.assertReferences(changes);
    const { required } = await this.languages.snapshot();
    const recordChanges = recordChangesOf(changes);
    return this.uow.run(async () => {
      const current = await this.live(id);
      if (current.version !== expectedVersion) throw new DomainError('common.version_conflict');
      await this.writeTranslations(id, current.translations, changes.translations ?? {});
      if (changes.speciesCodes !== undefined) {
        await this.products.setSpecies(id, [...new Set(changes.speciesCodes)]);
      }
      if (changes.ingredients !== undefined) {
        await this.products.setIngredients(id, normalizeIngredients(changes.ingredients));
      }
      const written = await this.get(id);
      const projected = withRecordChanges(written, recordChanges);
      assertPackComplete(projected.packQuantity, projected.packUnitCode);
      const diff = diffProducts(current, projected);
      if (diff.changedFields.length === 0) return current;
      if (projected.barcode !== null && projected.barcode !== current.barcode) {
        await this.assertBarcodeFree(projected.barcode, id);
      }
      if (current.status === 'published') assertPublishable(projected, required);
      const updated = await this.products.update(
        id,
        recordChanges,
        expectedVersion,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const product = await this.get(id);
      await this.publish(product, PRODUCT_UPDATED_EVENT, 'updated', diffProducts(current, product));
      return product;
    });
  }

  /** Makes the product live once it has what publishing needs; publishes `catalog.ProductPublished`. */
  async publishProduct(
    id: string,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    const { required } = await this.languages.snapshot();
    return this.uow.run(async () => {
      const current = await this.live(id);
      if (current.version !== expectedVersion) throw new DomainError('common.version_conflict');
      if (current.status === 'published') throw new DomainError('catalog.already_published');
      assertPublishable(current, required);
      const updated = await this.products.update(
        id,
        { status: 'published', publishedAt: now },
        expectedVersion,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const product = await this.get(id);
      await this.publish(
        product,
        PRODUCT_PUBLISHED_EVENT,
        'published',
        diffProducts(current, product),
      );
      return product;
    });
  }

  /** Takes the product off the storefront; it keeps its addresses and its last publish date. */
  async unpublishProduct(
    id: string,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    return this.uow.run(async () => {
      const current = await this.live(id);
      if (current.version !== expectedVersion) throw new DomainError('common.version_conflict');
      if (current.status !== 'published') throw new DomainError('catalog.not_published');
      const updated = await this.products.update(
        id,
        { status: 'draft' },
        expectedVersion,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const product = await this.get(id);
      await this.publish(
        product,
        PRODUCT_UPDATED_EVENT,
        'unpublished',
        diffProducts(current, product),
      );
      return product;
    });
  }

  /** Marks the product deleted; its rows, slugs and images stay, since offers and order lines may point at it. */
  async remove(id: string, actorUserId: string, now: Date = new Date()): Promise<Product> {
    return this.uow.run(async () => {
      const current = await this.live(id);
      const updated = await this.products.update(
        id,
        { deletedAt: now },
        current.version,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const product = await this.get(id);
      await this.publish(product, PRODUCT_UPDATED_EVENT, 'deleted', {
        changedFields: ['deletedAt'],
        before: { deletedAt: null },
        after: { deletedAt: now.toISOString() },
      });
      return product;
    });
  }

  /** Attaches an upload as the product's last image. The object must exist (422 `catalog.image_upload_missing`). */
  async addImage(
    id: string,
    uploadKey: string,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    const object = await this.describeImage(uploadKey);
    if (object === undefined) throw new DomainError('catalog.image_upload_missing');
    return this.attachImage(id, object, actorUserId, now);
  }

  /** What the bucket holds under an upload key, shaped for `attachImage`; undefined when nothing is there. Call it outside a transaction. */
  async describeImage(uploadKey: string): Promise<KnownImage | undefined> {
    const object = await this.images.head(uploadKey);
    if (object === undefined) return undefined;
    return {
      storageKey: uploadKey,
      contentType: object.contentType ?? 'application/octet-stream',
      sizeBytes: object.sizeBytes,
    };
  }

  /**
   * Attaches an image whose object was already checked (`describeImage`, or one the worker
   * wrote itself) as the product's last image: 409 `catalog.image_already_attached` when a product
   * has it, 422 `catalog.too_many_images` past the cap. The product gets a new version.
   */
  async attachImage(
    id: string,
    image: KnownImage,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    return this.uow.run(async () => {
      const current = await this.live(id);
      if (current.images.length >= MAX_PRODUCT_IMAGES) {
        throw new DomainError('catalog.too_many_images', { max: MAX_PRODUCT_IMAGES });
      }
      await this.products.insertImage(id, { ...image, createdBy: actorUserId });
      return this.bump(current, actorUserId, now);
    });
  }

  /**
   * Merges `duplicateId` into `survivorId` (spec, "Admin and operations": merge duplicates). The
   * survivor keeps everything it has and takes what it lacks (`planMerge`); every address the
   * duplicate ever had now redirects to the survivor; the duplicate ends deleted with
   * `mergedIntoId` set and publishes `catalog.ProductMerged`, which Offers and Search follow. Both
   * versions are the ones the client read (409 `common.version_conflict`). 422
   * `catalog.merge_same_product` for one product twice, 409 `catalog.merge_target_draft` when the
   * duplicate is published and the survivor is not, since buyers would lose the page.
   */
  async merge(
    survivorId: string,
    duplicateId: string,
    versions: { readonly survivor: number; readonly duplicate: number },
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<MergeResult> {
    return this.uow.run(async () => {
      const survivor = await this.live(survivorId);
      const duplicate = await this.live(duplicateId);
      assertMergeable(survivor, duplicate);
      if (survivor.version !== versions.survivor || duplicate.version !== versions.duplicate) {
        throw new DomainError('common.version_conflict');
      }
      const plan = planMerge(survivor, duplicate);
      // The duplicate goes first: once it is deleted its barcode is free for the survivor to take.
      await this.products.deleteTranslations(duplicate.id);
      const removed = await this.products.update(
        duplicate.id,
        { deletedAt: now, mergedIntoId: survivor.id },
        duplicate.version,
        actorUserId,
        now,
      );
      if (removed === undefined) throw new DomainError('common.version_conflict');
      await this.products.moveSlugs(duplicate.id, survivor.id);
      for (const translation of plan.translations) {
        await this.products.upsertTranslation(survivor.id, translation);
      }
      if (plan.speciesCodes !== undefined) {
        await this.products.setSpecies(survivor.id, plan.speciesCodes);
      }
      if (plan.ingredients !== undefined) {
        await this.products.setIngredients(survivor.id, plan.ingredients);
      }
      if (plan.imageIds.length > 0) {
        await this.products.moveImages(plan.imageIds, survivor.id, survivor.images.length);
      }
      const updated = await this.products.update(
        survivor.id,
        plan.fill,
        survivor.version,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const merged = await this.get(duplicate.id);
      const product = await this.get(survivor.id);
      await this.publish(
        merged,
        PRODUCT_MERGED_EVENT,
        'merged',
        mergedProductDiff(duplicate, merged),
      );
      await this.publish(
        product,
        PRODUCT_UPDATED_EVENT,
        'updated',
        survivorDiff(survivor, product, duplicate.id),
      );
      return { product, merged };
    });
  }

  /** The row goes first and the object after the commit: an image nobody lists is the lesser harm. */
  async removeImage(
    id: string,
    imageId: string,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    const removed = await this.uow.run(async () => {
      const current = await this.live(id);
      const image = await this.products.deleteImage(id, imageId);
      if (image === undefined) throw new DomainError('common.not_found');
      return { image, product: await this.bump(current, actorUserId, now) };
    });
    await this.images.delete(removed.image.storageKey);
    return removed.product;
  }

  /** Every image of the product, once each, in the new order. */
  async reorderImages(
    id: string,
    imageIds: readonly string[],
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Product> {
    return this.uow.run(async () => {
      const current = await this.live(id);
      const ids = new Set(current.images.map((image) => image.id));
      if (
        imageIds.length !== ids.size ||
        new Set(imageIds).size !== imageIds.length ||
        imageIds.some((imageId) => !ids.has(imageId))
      ) {
        invalidFields([{ pointer: '/imageIds', code: 'validation.invalid_value' }]);
      }
      await this.products.reorderImages(id, imageIds);
      return this.bump(current, actorUserId, now);
    });
  }

  /** The product as it is, 409 `catalog.product_deleted` once deleted. */
  private async live(id: string): Promise<Product> {
    const product = await this.get(id);
    if (product.deletedAt !== null) throw new DomainError('catalog.product_deleted');
    return product;
  }

  /** A new version for a change of the product's lists, with its events. */
  private async bump(current: Product, actorUserId: string, now: Date): Promise<Product> {
    const updated = await this.products.update(current.id, {}, current.version, actorUserId, now);
    if (updated === undefined) throw new DomainError('common.version_conflict');
    const product = await this.get(current.id);
    await this.publish(product, PRODUCT_UPDATED_EVENT, 'updated', diffProducts(current, product));
    return product;
  }

  private async assertLanguagesKnown(codes: readonly string[]): Promise<void> {
    if (codes.length === 0) return;
    const { active } = await this.languages.snapshot();
    const unknown = codes.find((code) => !active.includes(code));
    if (unknown !== undefined) {
      throw new DomainError('catalog.unknown_language', { language: unknown });
    }
  }

  /** Every term, pack unit and tax category the fields name must exist and be live. */
  private async assertReferences(fields: ProductFields): Promise<void> {
    if (fields.categoryId !== undefined) {
      const category = await this.terms.find('category', fields.categoryId);
      if (category?.deletedAt !== null) {
        unknownReference('categoryId', '/categoryId', fields.categoryId);
      }
    }
    if (fields.brandId != null) {
      const brand = await this.terms.find('brand', fields.brandId);
      if (brand?.deletedAt !== null) unknownReference('brandId', '/brandId', fields.brandId);
    }
    if (fields.manufacturerId != null) {
      const manufacturer = await this.terms.find('manufacturer', fields.manufacturerId);
      if (manufacturer === undefined) {
        unknownReference('manufacturerId', '/manufacturerId', fields.manufacturerId);
      }
    }
    if (fields.packUnitCode != null) {
      const unit = await this.terms.findByCode('pack_unit', fields.packUnitCode);
      if (unit === undefined) {
        unknownReference('packUnitCode', '/packUnitCode', fields.packUnitCode);
      }
    }
    if (fields.taxCategory !== undefined && !this.taxCategories.isKnown(fields.taxCategory)) {
      unknownReference('taxCategory', '/taxCategory', fields.taxCategory);
    }
    for (const [index, code] of (fields.speciesCodes ?? []).entries()) {
      const species = await this.terms.findByCode('species', code);
      if (species === undefined) {
        unknownReference('speciesCodes', `/speciesCodes/${String(index)}`, code);
      }
    }
    for (const [index, item] of (fields.ingredients ?? []).entries()) {
      const ingredient = await this.terms.find('active_ingredient', item.ingredientId);
      if (ingredient === undefined) {
        unknownReference(
          'ingredients',
          `/ingredients/${String(index)}/ingredientId`,
          item.ingredientId,
        );
      }
    }
  }

  private async assertBarcodeFree(barcode: string, exceptId: string | null): Promise<void> {
    const other = await this.products.findByBarcode(barcode);
    if (other !== undefined && other.id !== exceptId) {
      throw new DomainError('catalog.barcode_taken', { barcode });
    }
  }

  /** Writes the languages in `inputs`: a new row gets a slug from its name unless one is given; an existing row keeps its slug unless one is given. */
  private async writeTranslations(
    productId: string,
    existing: readonly ProductTranslation[],
    inputs: Readonly<Record<string, ProductTranslationInput>>,
  ): Promise<void> {
    for (const [languageCode, input] of Object.entries(inputs)) {
      const current = existing.find((translation) => translation.languageCode === languageCode);
      const name = input.name.trim();
      const description =
        input.description === undefined
          ? (current?.description ?? null)
          : (input.description?.trim() ?? null);
      let slug = current?.slug;
      if (input.slug !== undefined) {
        if (!isValidSlug(input.slug)) {
          throw new DomainError('catalog.slug_taken', { language: languageCode, slug: input.slug });
        }
        if (input.slug !== current?.slug) {
          slug = await this.reserveSlug(productId, languageCode, input.slug, false);
        }
      } else if (current === undefined) {
        slug = await this.reserveSlug(productId, languageCode, slugify(name), true);
      }
      if (slug === undefined)
        throw new Error(`product ${productId} has no slug in ${languageCode}`);
      await this.products.upsertTranslation(productId, {
        languageCode,
        name,
        description: description === '' ? null : description,
        slug,
      });
    }
  }

  private reserveSlug(
    productId: string,
    languageCode: string,
    wanted: string,
    fromName: boolean,
  ): Promise<string> {
    return reserveFreeSlug(wanted, languageCode, fromName, productId.slice(-12), (slug) =>
      this.products.reserveSlug(productId, languageCode, slug),
    );
  }

  private async publish(
    product: Product,
    type: string,
    action: AuditAction,
    diff: ProductDiff,
  ): Promise<void> {
    await this.events.publish({
      type,
      aggregateType: AGGREGATE_TYPE,
      aggregateId: product.id,
      sequenceNumber: product.version,
      payload: productEventPayload(product, product.deletedAt !== null),
    });
    await this.events.publish(
      auditEvent({
        module: 'catalog',
        aggregateId: product.id,
        sequenceNumber: product.version,
        record: {
          action: `product.${action}`,
          entityType: ENTITY_TYPE,
          entityId: product.id,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
        },
      }),
    );
  }
}

/** The product as the row changes will leave it, for the checks that run before the write. */
function withRecordChanges(product: Product, changes: ProductRecordChanges): Product {
  return {
    ...product,
    categoryId: changes.categoryId ?? product.categoryId,
    brandId: changes.brandId === undefined ? product.brandId : changes.brandId,
    manufacturerId:
      changes.manufacturerId === undefined ? product.manufacturerId : changes.manufacturerId,
    barcode: changes.barcode === undefined ? product.barcode : changes.barcode,
    packQuantity: changes.packQuantity === undefined ? product.packQuantity : changes.packQuantity,
    packUnitCode: changes.packUnitCode === undefined ? product.packUnitCode : changes.packUnitCode,
    dispensingClass: changes.dispensingClass ?? product.dispensingClass,
    storageClass: changes.storageClass ?? product.storageClass,
    taxCategory: changes.taxCategory ?? product.taxCategory,
  };
}

/** A pack size is a quantity and a unit together, or neither. */
function assertPackComplete(quantity: number | null, unitCode: string | null): void {
  if ((quantity === null) === (unitCode === null)) return;
  invalidFields([
    { pointer: quantity === null ? '/packQuantity' : '/packUnitCode', code: 'validation.required' },
  ]);
}

function assertPublishable(product: Product, required: readonly string[]): void {
  const gaps = publishGaps(product, required);
  if (gaps.length > 0) {
    throw new DomainError('catalog.publish_incomplete', { count: gaps.length }, gaps);
  }
}
