import { pickTranslation } from '@vet/i18n';
import type { z } from 'zod';
import type { ImageUrls, LanguageDirectory } from '../application/ports.js';
import type { CatalogTerms, ResolvedTerm } from '../application/terms.js';
import { missingProductLanguages, type Product, publishGaps } from '../domain/product.js';
import type { AdminProductResponse, ProductResponse, ProductSummaryResponse } from './schemas.js';

export type AdminProductBody = z.infer<typeof AdminProductResponse>;
export type ProductSummaryBody = z.infer<typeof ProductSummaryResponse>;
export type ProductBody = z.infer<typeof ProductResponse>;

/** The terms of one language, by id or code, for the names a product page shows. */
export interface ViewContext {
  readonly language: string;
  readonly order: readonly string[];
  readonly categories: ReadonlyMap<string, ResolvedTerm>;
  readonly brands: ReadonlyMap<string, ResolvedTerm>;
  readonly manufacturers: ReadonlyMap<string, ResolvedTerm>;
  readonly species: ReadonlyMap<string, ResolvedTerm>;
  readonly ingredients: ReadonlyMap<string, ResolvedTerm>;
  readonly units: ReadonlyMap<string, ResolvedTerm>;
}

function byId(terms: readonly ResolvedTerm[]): Map<string, ResolvedTerm> {
  return new Map(terms.map((term) => [term.id, term]));
}

function byCode(terms: readonly ResolvedTerm[]): Map<string, ResolvedTerm> {
  return new Map(terms.map((term) => [term.code ?? term.id, term]));
}

/** The product bodies of the admin and public routes: text in one language, images with their links. */
export class ProductViews {
  constructor(
    private readonly terms: CatalogTerms,
    private readonly languages: LanguageDirectory,
    private readonly imageUrls: ImageUrls,
  ) {}

  async context(language: string): Promise<ViewContext> {
    const [order, categories, brands, manufacturers, species, ingredients, units] =
      await Promise.all([
        this.languages.order(language),
        this.terms.resolve('category', language),
        this.terms.resolve('brand', language),
        this.terms.resolve('manufacturer', language),
        this.terms.resolve('species', language),
        this.terms.resolve('active_ingredient', language),
        this.terms.resolve('pack_unit', language),
      ]);
    return {
      language,
      order,
      categories: byId(categories),
      brands: byId(brands),
      manufacturers: byId(manufacturers),
      species: byCode(species),
      ingredients: byId(ingredients),
      units: byCode(units),
    };
  }

  async admin(product: Product, required: readonly string[]): Promise<AdminProductBody> {
    const translations: AdminProductBody['translations'] = {};
    for (const translation of product.translations) {
      translations[translation.languageCode] = {
        name: translation.name,
        description: translation.description,
        slug: translation.slug,
      };
    }
    return {
      id: product.id,
      status: product.status,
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
      images: await Promise.all(
        product.images.map(async (image) => ({
          id: image.id,
          url: await this.imageUrls.url(image.storageKey),
          contentType: image.contentType,
          sizeBytes: image.sizeBytes,
          position: image.position,
        })),
      ),
      translations,
      missingLanguages: missingProductLanguages(product, required),
      publishGaps: publishGaps(product, required).map((gap) => gap.pointer ?? ''),
      version: product.version,
      publishedAt: product.publishedAt?.toISOString() ?? null,
      deletedAt: product.deletedAt?.toISOString() ?? null,
      mergedIntoId: product.mergedIntoId,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
      updatedBy: product.updatedBy,
    };
  }

  /** Undefined when the product has no text in any language of the order (never for a published product). */
  async summary(product: Product, context: ViewContext): Promise<ProductSummaryBody | undefined> {
    const translation = pickTranslation(product.translations, context.order);
    if (translation === undefined) return undefined;
    const category = context.categories.get(product.categoryId);
    const brand = product.brandId === null ? undefined : context.brands.get(product.brandId);
    const unit =
      product.packUnitCode === null ? undefined : context.units.get(product.packUnitCode);
    const [main] = product.images;
    return {
      id: product.id,
      name: translation.name,
      slug: translation.slug,
      language: translation.languageCode,
      image: main === undefined ? null : await this.imageUrls.url(main.storageKey),
      category: {
        id: product.categoryId,
        name: category?.name ?? '',
        slug: category?.slug ?? '',
      },
      brand:
        product.brandId === null
          ? null
          : { id: product.brandId, name: brand?.name ?? '', slug: brand?.slug ?? '' },
      pack:
        product.packQuantity === null || product.packUnitCode === null
          ? null
          : {
              quantity: product.packQuantity,
              unitCode: product.packUnitCode,
              unitName: unit?.name ?? product.packUnitCode,
            },
      speciesCodes: [...product.speciesCodes],
    };
  }

  async detail(product: Product, context: ViewContext): Promise<ProductBody | undefined> {
    const summary = await this.summary(product, context);
    if (summary === undefined) return undefined;
    const translation = pickTranslation(product.translations, context.order);
    const slugs: ProductBody['slugs'] = {};
    for (const row of product.translations) slugs[row.languageCode] = row.slug;
    const manufacturer =
      product.manufacturerId === null
        ? undefined
        : context.manufacturers.get(product.manufacturerId);
    return {
      ...summary,
      description: translation?.description ?? null,
      slugs,
      manufacturer:
        product.manufacturerId === null
          ? null
          : { id: product.manufacturerId, name: manufacturer?.name ?? '' },
      barcode: product.barcode,
      dispensingClass: product.dispensingClass,
      storageClass: product.storageClass,
      species: product.speciesCodes.map((code) => ({
        code,
        name: context.species.get(code)?.name ?? code,
      })),
      ingredients: product.ingredients.map((item) => ({
        id: item.ingredientId,
        name: context.ingredients.get(item.ingredientId)?.name ?? '',
        strength: item.strength,
      })),
      images: await Promise.all(
        product.images.map(async (image) => ({
          id: image.id,
          url: await this.imageUrls.url(image.storageKey),
        })),
      ),
      publishedAt: (product.publishedAt ?? product.updatedAt).toISOString(),
    };
  }
}
