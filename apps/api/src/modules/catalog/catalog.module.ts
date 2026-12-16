import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { STORAGE_CONFIG, type StorageConfig } from '../../shared/storage/config.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../../shared/storage/object-storage.js';
import { Languages, PlatformModule, TaxRates } from '../platform/index.js';
import { AdminCsvController } from './api/admin-csv.controller.js';
import { AdminProductsController } from './api/admin-products.controller.js';
import { AdminTermsController } from './api/admin-terms.controller.js';
import { CatalogController } from './api/catalog.controller.js';
import { ProductViews } from './api/product-views.js';
import { CatalogExport } from './application/export.js';
import { CatalogImport } from './application/import.js';
import { LaunchTerms } from './application/launch-terms.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  IMAGE_STORAGE,
  IMAGE_URLS,
  type ImageStorage,
  type ImageUrls,
  IMPORT_FILES,
  type ImportFiles,
  LANGUAGE_DIRECTORY,
  type LanguageDirectory,
  PRODUCTS_REPOSITORY,
  type ProductsRepository,
  TAX_CATEGORY_DIRECTORY,
  type TaxCategoryDirectory,
  TERMS_REPOSITORY,
  type TermsRepository,
} from './application/ports.js';
import { CatalogImages } from './application/catalog-images.js';
import { CatalogProducts } from './application/products.js';
import { CatalogTerms } from './application/terms.js';
import type { DB } from './infrastructure/database.types.js';
import { ProductImageStorage, ProductImageUrls } from './infrastructure/images.js';
import { KyselyProductsRepository } from './infrastructure/products.repository.js';
import { KyselyTermsRepository } from './infrastructure/terms.repository.js';

/**
 * Catalog module. Owns the `catalog` database schema; no other module may read its tables.
 * Owns: products, categories, brands, manufacturers, species, active ingredients, pack units,
 * tax categories, product requests, translations and slug history. Publishes: ProductPublished,
 * ProductUpdated, CatalogTermUpdated, AuditRecorded. Asks Platform which languages exist and
 * which a publish needs.
 */
@Module({
  imports: [DatabaseModule.forModule('catalog'), EventsModule.forModule('catalog'), PlatformModule],
  controllers: [
    AdminTermsController,
    AdminProductsController,
    AdminCsvController,
    CatalogController,
  ],
  providers: [
    {
      provide: PRODUCTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyProductsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: TERMS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>, products: ProductsRepository) =>
        new KyselyTermsRepository(db, products),
      inject: [ModuleDatabase, PRODUCTS_REPOSITORY],
    },
    { provide: LANGUAGE_DIRECTORY, useExisting: Languages },
    { provide: TAX_CATEGORY_DIRECTORY, useExisting: TaxRates },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: IMAGE_STORAGE,
      useFactory: (storage: ObjectStorage) => new ProductImageStorage(storage),
      inject: [OBJECT_STORAGE],
    },
    {
      provide: IMAGE_URLS,
      useFactory: (config: StorageConfig, storage: ObjectStorage) =>
        new ProductImageUrls(config, storage),
      inject: [STORAGE_CONFIG, OBJECT_STORAGE],
    },
    { provide: IMPORT_FILES, useExisting: OBJECT_STORAGE },
    {
      provide: CatalogImages,
      useFactory: (urls: ImageUrls) => new CatalogImages(urls),
      inject: [IMAGE_URLS],
    },
    {
      provide: CatalogTerms,
      useFactory: (
        terms: TermsRepository,
        languages: LanguageDirectory,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new CatalogTerms(terms, languages, uow, events),
      inject: [TERMS_REPOSITORY, LANGUAGE_DIRECTORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: LaunchTerms,
      useFactory: (terms: CatalogTerms, repository: TermsRepository) =>
        new LaunchTerms(terms, repository),
      inject: [CatalogTerms, TERMS_REPOSITORY],
    },
    {
      provide: CatalogProducts,
      useFactory: (
        products: ProductsRepository,
        terms: TermsRepository,
        languages: LanguageDirectory,
        taxCategories: TaxCategoryDirectory,
        images: ImageStorage,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new CatalogProducts(products, terms, languages, taxCategories, images, uow, events),
      inject: [
        PRODUCTS_REPOSITORY,
        TERMS_REPOSITORY,
        LANGUAGE_DIRECTORY,
        TAX_CATEGORY_DIRECTORY,
        IMAGE_STORAGE,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: CatalogImport,
      useFactory: (
        products: CatalogProducts,
        terms: CatalogTerms,
        productsRepository: ProductsRepository,
        termsRepository: TermsRepository,
        languages: LanguageDirectory,
        files: ImportFiles,
        uow: UnitOfWork,
      ) =>
        new CatalogImport(
          products,
          terms,
          productsRepository,
          termsRepository,
          languages,
          files,
          uow,
        ),
      inject: [
        CatalogProducts,
        CatalogTerms,
        PRODUCTS_REPOSITORY,
        TERMS_REPOSITORY,
        LANGUAGE_DIRECTORY,
        IMPORT_FILES,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: CatalogExport,
      useFactory: (
        products: ProductsRepository,
        terms: TermsRepository,
        languages: LanguageDirectory,
      ) => new CatalogExport(products, terms, languages),
      inject: [PRODUCTS_REPOSITORY, TERMS_REPOSITORY, LANGUAGE_DIRECTORY],
    },
    {
      provide: ProductViews,
      useFactory: (terms: CatalogTerms, languages: LanguageDirectory, imageUrls: ImageUrls) =>
        new ProductViews(terms, languages, imageUrls),
      inject: [CatalogTerms, LANGUAGE_DIRECTORY, IMAGE_URLS],
    },
  ],
  exports: [CatalogTerms, CatalogProducts, CatalogImages],
})
export class CatalogModule {}
