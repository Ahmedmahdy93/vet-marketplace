import { type Selectable, sql } from 'kysely';
import { DomainError } from '@vet/contracts';
import { DatabaseQueryError } from '../../../shared/database/index.js';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewProductImage,
  NewProductRecord,
  ProductListFilter,
  ProductPage,
  ProductRecordChanges,
  ProductsRepository,
} from '../application/ports.js';
import {
  isDispensingClass,
  isProductStatus,
  isStorageClass,
  type Product,
  type ProductImage,
  type ProductIngredient,
  type ProductRecord,
  type ProductTranslation,
} from '../domain/product.js';
import { TERM_RULES, type TermRecord, translationKey } from '../domain/term.js';
import type { DB, ProductImages, Products } from './database.types.js';

const BARCODE_INDEX = 'products_barcode_key';
const IMAGE_KEY_CONSTRAINT = 'product_images_storage_key_key';

function toRecord(row: Selectable<Products>): ProductRecord {
  return {
    id: row.id,
    categoryId: row.categoryId,
    brandId: row.brandId,
    manufacturerId: row.manufacturerId,
    barcode: row.barcode,
    packQuantity: row.packQuantity,
    packUnitCode: row.packUnitCode,
    dispensingClass: isDispensingClass(row.dispensingClass) ? row.dispensingClass : 'otc',
    storageClass: isStorageClass(row.storageClass) ? row.storageClass : 'ambient',
    taxCategory: row.taxCategory,
    status: isProductStatus(row.status) ? row.status : 'draft',
    publishedAt: row.publishedAt,
    version: Number(row.version),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
    deletedAt: row.deletedAt,
    mergedIntoId: row.mergedIntoId,
  };
}

function toImage(row: Selectable<ProductImages>): ProductImage {
  return {
    id: row.id,
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: Number(row.sizeBytes),
    position: row.position,
    createdAt: row.createdAt,
  };
}

function violates(error: unknown, constraint: string): boolean {
  return (
    error instanceof DatabaseQueryError &&
    error.sqlState === '23505' &&
    error.constraint === constraint
  );
}

/** Which column of `catalog.products` points at a kind of term, for `countByTerm`. */
const TERM_COLUMNS: Readonly<
  Record<string, 'categoryId' | 'brandId' | 'manufacturerId' | 'packUnitCode'>
> = {
  category: 'categoryId',
  brand: 'brandId',
  manufacturer: 'manufacturerId',
  pack_unit: 'packUnitCode',
};

export class KyselyProductsRepository implements ProductsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  private async withLists(records: readonly ProductRecord[]): Promise<Product[]> {
    if (records.length === 0) return [];
    const ids = records.map((record) => record.id);
    const [translationRows, speciesRows, ingredientRows, imageRows] = await Promise.all([
      this.db.query
        .selectFrom('productTranslations')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('languageCode')
        .execute(),
      this.db.query
        .selectFrom('productSpecies')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('speciesCode')
        .execute(),
      this.db.query
        .selectFrom('productIngredients')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('position')
        .orderBy('ingredientId')
        .execute(),
      this.db.query
        .selectFrom('productImages')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('position')
        .orderBy('createdAt')
        .orderBy('id')
        .execute(),
    ]);
    const translations = new Map<string, ProductTranslation[]>();
    for (const row of translationRows) {
      const list = translations.get(row.productId) ?? [];
      list.push({
        languageCode: row.languageCode,
        name: row.name,
        description: row.description,
        slug: row.slug,
      });
      translations.set(row.productId, list);
    }
    const species = new Map<string, string[]>();
    for (const row of speciesRows) {
      species.set(row.productId, [...(species.get(row.productId) ?? []), row.speciesCode]);
    }
    const ingredients = new Map<string, ProductIngredient[]>();
    for (const row of ingredientRows) {
      ingredients.set(row.productId, [
        ...(ingredients.get(row.productId) ?? []),
        { ingredientId: row.ingredientId, strength: row.strength },
      ]);
    }
    const images = new Map<string, ProductImage[]>();
    for (const row of imageRows) {
      images.set(row.productId, [...(images.get(row.productId) ?? []), toImage(row)]);
    }
    return records.map((record) => ({
      ...record,
      translations: translations.get(record.id) ?? [],
      speciesCodes: species.get(record.id) ?? [],
      ingredients: ingredients.get(record.id) ?? [],
      images: images.get(record.id) ?? [],
    }));
  }

  async find(id: string): Promise<Product | undefined> {
    const row = await this.db.query
      .selectFrom('products')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const [product] = await this.withLists([toRecord(row)]);
    return product;
  }

  async findBySlug(
    languageCode: string,
    slug: string,
  ): Promise<{ readonly product: Product; readonly current: boolean } | undefined> {
    const row = await this.db.query
      .selectFrom('productSlugs')
      .innerJoin('products', 'products.id', 'productSlugs.productId')
      .selectAll('products')
      .where('productSlugs.languageCode', '=', languageCode)
      .where('productSlugs.slug', '=', slug)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const [product] = await this.withLists([toRecord(row)]);
    if (product === undefined) return undefined;
    const translation = product.translations.find((item) => item.languageCode === languageCode);
    return { product, current: translation?.slug === slug };
  }

  async findByBarcode(barcode: string): Promise<ProductRecord | undefined> {
    const row = await this.db.query
      .selectFrom('products')
      .selectAll()
      .where('barcode', '=', barcode)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    return row === undefined ? undefined : toRecord(row);
  }

  async findMergedByBarcode(barcode: string): Promise<ProductRecord | undefined> {
    const row = await this.db.query
      .selectFrom('products')
      .selectAll()
      .where('barcode', '=', barcode)
      .where('mergedIntoId', 'is not', null)
      .orderBy('deletedAt', 'desc')
      .executeTakeFirst();
    return row === undefined ? undefined : toRecord(row);
  }

  async moveSlugs(fromProductId: string, toProductId: string): Promise<number> {
    const result = await this.db.query
      .updateTable('productSlugs')
      .set({ productId: toProductId })
      .where('productId', '=', fromProductId)
      .executeTakeFirst();
    return Number(result.numUpdatedRows);
  }

  async deleteTranslations(productId: string): Promise<void> {
    await this.db.query
      .deleteFrom('productTranslations')
      .where('productId', '=', productId)
      .execute();
  }

  async moveImages(
    imageIds: readonly string[],
    toProductId: string,
    firstPosition: number,
  ): Promise<void> {
    for (const [offset, imageId] of imageIds.entries()) {
      await this.db.query
        .updateTable('productImages')
        .set({ productId: toProductId, position: firstPosition + offset })
        .where('id', '=', imageId)
        .execute();
    }
  }

  async attachedImageKeys(keys: readonly string[]): Promise<ReadonlySet<string>> {
    if (keys.length === 0) return new Set();
    const rows = await this.db.query
      .selectFrom('productImages')
      .select('storageKey')
      .where('storageKey', 'in', [...keys])
      .execute();
    return new Set(rows.map((row) => row.storageKey));
  }

  async list(filter: ProductListFilter): Promise<ProductPage> {
    let query = this.db.query.selectFrom('products').selectAll('products');
    if (!filter.includeDeleted) query = query.where('deletedAt', 'is', null);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.categoryIds !== undefined) {
      if (filter.categoryIds.length === 0) return { products: [], nextCursor: null };
      query = query.where('categoryId', 'in', [...filter.categoryIds]);
    }
    if (filter.ids !== undefined) {
      if (filter.ids.length === 0) return { products: [], nextCursor: null };
      query = query.where('id', 'in', [...filter.ids]);
    }
    if (filter.brandId !== undefined) query = query.where('brandId', '=', filter.brandId);
    if (filter.manufacturerId !== undefined) {
      query = query.where('manufacturerId', '=', filter.manufacturerId);
    }
    const { speciesCode, missingLanguage, q, cursor } = filter;
    if (speciesCode !== undefined) {
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom('productSpecies')
            .select('productSpecies.productId')
            .whereRef('productSpecies.productId', '=', 'products.id')
            .where('productSpecies.speciesCode', '=', speciesCode),
        ),
      );
    }
    if (missingLanguage !== undefined) {
      query = query.where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('productTranslations')
              .select('productTranslations.productId')
              .whereRef('productTranslations.productId', '=', 'products.id')
              .where('productTranslations.languageCode', '=', missingLanguage),
          ),
        ),
      );
    }
    if (q !== undefined) {
      const needle = `%${q.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
      query = query.where((eb) =>
        eb.or([
          eb('barcode', '=', q),
          eb.exists(
            eb
              .selectFrom('productTranslations')
              .select('productTranslations.productId')
              .whereRef('productTranslations.productId', '=', 'products.id')
              .where('productTranslations.name', 'ilike', needle),
          ),
        ]),
      );
    }
    if (cursor !== undefined) query = query.where('id', '<', cursor);
    const rows = await query
      .orderBy('id', 'desc')
      .limit(filter.limit + 1)
      .execute();
    const page = rows.slice(0, filter.limit);
    const last = page.at(-1);
    return {
      products: await this.withLists(page.map(toRecord)),
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }

  async insert(record: NewProductRecord, now: Date): Promise<ProductRecord | undefined> {
    const row = await this.db.query
      .insertInto('products')
      .values({
        categoryId: record.categoryId,
        brandId: record.brandId,
        manufacturerId: record.manufacturerId,
        barcode: record.barcode,
        packQuantity: record.packQuantity,
        packUnitCode: record.packUnitCode,
        dispensingClass: record.dispensingClass,
        storageClass: record.storageClass,
        taxCategory: record.taxCategory,
        createdAt: now,
        updatedAt: now,
        updatedBy: record.updatedBy,
      })
      .onConflict((oc) => oc.column('barcode').where('deletedAt', 'is', null).doNothing())
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toRecord(row);
  }

  async update(
    id: string,
    changes: ProductRecordChanges,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<ProductRecord | undefined> {
    try {
      const row = await this.db.query
        .updateTable('products')
        .set({
          ...changes,
          version: sql`version + 1`,
          updatedAt: now,
          updatedBy,
        })
        .where('id', '=', id)
        .where('version', '=', String(expectedVersion))
        .where('deletedAt', 'is', null)
        .returningAll()
        .executeTakeFirst();
      return row === undefined ? undefined : toRecord(row);
    } catch (error) {
      if (violates(error, BARCODE_INDEX) && changes.barcode != null) {
        throw new DomainError('catalog.barcode_taken', { barcode: changes.barcode });
      }
      throw error;
    }
  }

  async reserveSlug(productId: string, languageCode: string, slug: string): Promise<boolean> {
    const inserted = await this.db.query
      .insertInto('productSlugs')
      .values({ productId, languageCode, slug })
      .onConflict((oc) => oc.columns(['languageCode', 'slug']).doNothing())
      .returning('productId')
      .executeTakeFirst();
    if (inserted !== undefined) return true;
    const owner = await this.db.query
      .selectFrom('productSlugs')
      .select('productId')
      .where('languageCode', '=', languageCode)
      .where('slug', '=', slug)
      .executeTakeFirst();
    return owner?.productId === productId;
  }

  async upsertTranslation(productId: string, translation: ProductTranslation): Promise<void> {
    await this.db.query
      .insertInto('productTranslations')
      .values({
        productId,
        languageCode: translation.languageCode,
        name: translation.name,
        description: translation.description,
        slug: translation.slug,
      })
      .onConflict((oc) =>
        oc.columns(['productId', 'languageCode']).doUpdateSet({
          name: translation.name,
          description: translation.description,
          slug: translation.slug,
        }),
      )
      .execute();
  }

  async setSpecies(productId: string, codes: readonly string[]): Promise<void> {
    await this.db.query.deleteFrom('productSpecies').where('productId', '=', productId).execute();
    if (codes.length === 0) return;
    await this.db.query
      .insertInto('productSpecies')
      .values(codes.map((speciesCode) => ({ productId, speciesCode })))
      .execute();
  }

  async setIngredients(
    productId: string,
    ingredients: readonly ProductIngredient[],
  ): Promise<void> {
    await this.db.query
      .deleteFrom('productIngredients')
      .where('productId', '=', productId)
      .execute();
    if (ingredients.length === 0) return;
    await this.db.query
      .insertInto('productIngredients')
      .values(
        ingredients.map((item, position) => ({
          productId,
          ingredientId: item.ingredientId,
          strength: item.strength,
          position,
        })),
      )
      .execute();
  }

  async insertImage(productId: string, image: NewProductImage): Promise<ProductImage> {
    const { count } = await this.db.query
      .selectFrom('productImages')
      .select(({ fn }) => fn.countAll<string>().as('count'))
      .where('productId', '=', productId)
      .executeTakeFirstOrThrow();
    try {
      const row = await this.db.query
        .insertInto('productImages')
        .values({
          productId,
          storageKey: image.storageKey,
          contentType: image.contentType,
          sizeBytes: String(image.sizeBytes),
          position: Number(count),
          createdBy: image.createdBy,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      return toImage(row);
    } catch (error) {
      if (violates(error, IMAGE_KEY_CONSTRAINT)) {
        throw new DomainError('catalog.image_already_attached');
      }
      throw error;
    }
  }

  async deleteImage(productId: string, imageId: string): Promise<ProductImage | undefined> {
    const row = await this.db.query
      .deleteFrom('productImages')
      .where('productId', '=', productId)
      .where('id', '=', imageId)
      .returningAll()
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const rest = await this.db.query
      .selectFrom('productImages')
      .select('id')
      .where('productId', '=', productId)
      .orderBy('position')
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    await this.reorderImages(
      productId,
      rest.map((image) => image.id),
    );
    return toImage(row);
  }

  async reorderImages(productId: string, imageIds: readonly string[]): Promise<void> {
    for (const [position, imageId] of imageIds.entries()) {
      await this.db.query
        .updateTable('productImages')
        .set({ position })
        .where('productId', '=', productId)
        .where('id', '=', imageId)
        .execute();
    }
  }

  async countByTerm(term: TermRecord): Promise<number> {
    const column = TERM_COLUMNS[term.kind];
    let query = this.db.query
      .selectFrom('products')
      .select(({ fn }) => fn.countAll<string>().as('count'))
      .where('deletedAt', 'is', null);
    if (column !== undefined) {
      query = query.where(column, '=', translationKey(term));
    } else if (term.kind === 'species') {
      const code = translationKey(term);
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom('productSpecies')
            .select('productSpecies.productId')
            .whereRef('productSpecies.productId', '=', 'products.id')
            .where('productSpecies.speciesCode', '=', code),
        ),
      );
    } else if (term.kind === 'active_ingredient') {
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom('productIngredients')
            .select('productIngredients.productId')
            .whereRef('productIngredients.productId', '=', 'products.id')
            .where('productIngredients.ingredientId', '=', term.id),
        ),
      );
    } else {
      throw new Error(`No product column for ${TERM_RULES[term.kind].aggregateType}`);
    }
    const { count } = await query.executeTakeFirstOrThrow();
    return Number(count);
  }
}
