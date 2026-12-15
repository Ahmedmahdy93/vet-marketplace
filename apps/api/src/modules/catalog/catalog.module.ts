import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { STORAGE_CONFIG, type StorageConfig } from '../../shared/storage/config.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../../shared/storage/object-storage.js';
import { Languages, PlatformModule, TaxRates } from '../platform/index.js';
import { SellerAccess, SellerDirectory, SellersModule } from '../sellers/index.js';
import { AdminCsvController } from './api/admin-csv.controller.js';
import { AdminDuplicatesController } from './api/admin-duplicates.controller.js';
import { AdminProductsController } from './api/admin-products.controller.js';
import { AdminTermsController } from './api/admin-terms.controller.js';
import { CatalogController } from './api/catalog.controller.js';
import {
  AdminProductRequestsController,
  SellerProductRequestsController,
} from './api/product-requests.controller.js';
import { ProductViews } from './api/product-views.js';
import { SellerRequestScope } from './api/request-scope.js';
import { ProductRequestViews } from './api/request-views.js';
import { ProductDuplicates } from './application/duplicates.js';
import { CatalogExport } from './application/export.js';
import { ImageFetches } from './application/image-fetches.js';
import { CatalogImport } from './application/import.js';
import { LaunchTerms } from './application/launch-terms.js';
import {
  DUPLICATES_REPOSITORY,
  type DuplicatesRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  IMAGE_FETCH_QUEUE,
  IMAGE_FETCHER,
  IMAGE_FETCHES_REPOSITORY,
  IMAGE_STORAGE,
  IMAGE_URLS,
  type ImageFetcher,
  type ImageFetchesRepository,
  type ImageFetchQueue,
  type ImageStorage,
  type ImageUrls,
  IMPORT_FILES,
  type ImportFiles,
  LANGUAGE_DIRECTORY,
  type LanguageDirectory,
  PRODUCT_REQUESTS_REPOSITORY,
  type ProductRequestsRepository,
  PRODUCTS_REPOSITORY,
  type ProductsRepository,
  SELLER_ACCESS,
  SELLER_NAMES,
  TAX_CATEGORY_DIRECTORY,
  type TaxCategoryDirectory,
  TERMS_REPOSITORY,
  type TermsRepository,
} from './application/ports.js';
import { CatalogImages } from './application/catalog-images.js';
import { ProductRequests } from './application/product-requests.js';
import { CatalogProducts } from './application/products.js';
import { CatalogTerms } from './application/terms.js';
import type { DB } from './infrastructure/database.types.js';
import { KyselyDuplicatesRepository } from './infrastructure/duplicates.repository.js';
import { ImageFetchJob } from './infrastructure/image-fetch-job.js';
import { HttpImageFetcher } from './infrastructure/image-fetcher.js';
import { KyselyImageFetchesRepository } from './infrastructure/image-fetches.repository.js';
import { ProductImageStorage, ProductImageUrls } from './infrastructure/images.js';
import { KyselyProductRequestsRepository } from './infrastructure/product-requests.repository.js';
import { KyselyProductsRepository } from './infrastructure/products.repository.js';
import { KyselyTermsRepository } from './infrastructure/terms.repository.js';

/**
 * Catalog module. Owns the `catalog` database schema; no other module may read its tables.
 * Owns: products, categories, brands, manufacturers, species, active ingredients, pack units,
 * translations and slug history, the duplicate finder's dismissals, product requests, and the
 * pictures the worker fetches for imported products. Publishes: ProductPublished, ProductUpdated,
 * ProductMerged, CatalogTermUpdated, ProductRequestSubmitted|Withdrawn|Decided, AuditRecorded.
 * Asks Platform which languages exist and which a publish needs, Sellers who may act for a
 * seller (`SellerAccess`) and what a seller is called (`SellerDirectory`).
 */
@Module({
  imports: [
    DatabaseModule.forModule('catalog'),
    EventsModule.forModule('catalog'),
    PlatformModule,
    SellersModule,
  ],
  controllers: [
    AdminTermsController,
    AdminProductsController,
    AdminDuplicatesController,
    AdminProductRequestsController,
    AdminCsvController,
    SellerProductRequestsController,
    CatalogController,
  ],
  providers: [
    {
      provide: DUPLICATES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyDuplicatesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: PRODUCT_REQUESTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyProductRequestsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: IMAGE_FETCHES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyImageFetchesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: IMAGE_FETCHER, useFactory: () => new HttpImageFetcher() },
    { provide: IMAGE_FETCH_QUEUE, useExisting: ImageFetchJob },
    { provide: SELLER_ACCESS, useExisting: SellerAccess },
    { provide: SELLER_NAMES, useExisting: SellerDirectory },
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
      provide: ProductDuplicates,
      useFactory: (
        duplicates: DuplicatesRepository,
        products: ProductsRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new ProductDuplicates(duplicates, products, uow, events),
      inject: [DUPLICATES_REPOSITORY, PRODUCTS_REPOSITORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: ProductRequests,
      useFactory: (
        requests: ProductRequestsRepository,
        products: CatalogProducts,
        productsRepository: ProductsRepository,
        terms: TermsRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new ProductRequests(requests, products, productsRepository, terms, uow, events),
      inject: [
        PRODUCT_REQUESTS_REPOSITORY,
        CatalogProducts,
        PRODUCTS_REPOSITORY,
        TERMS_REPOSITORY,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    {
      provide: ImageFetches,
      useFactory: (
        fetches: ImageFetchesRepository,
        products: CatalogProducts,
        productsRepository: ProductsRepository,
        fetcher: ImageFetcher,
        images: ImageStorage,
      ) => new ImageFetches(fetches, products, productsRepository, fetcher, images),
      inject: [
        IMAGE_FETCHES_REPOSITORY,
        CatalogProducts,
        PRODUCTS_REPOSITORY,
        IMAGE_FETCHER,
        IMAGE_STORAGE,
      ],
    },
    ImageFetchJob,
    {
      provide: CatalogImport,
      useFactory: (
        products: CatalogProducts,
        terms: CatalogTerms,
        productsRepository: ProductsRepository,
        termsRepository: TermsRepository,
        duplicates: DuplicatesRepository,
        fetches: ImageFetchesRepository,
        fetchQueue: ImageFetchQueue,
        languages: LanguageDirectory,
        files: ImportFiles,
        uow: UnitOfWork,
      ) =>
        new CatalogImport(
          products,
          terms,
          productsRepository,
          termsRepository,
          duplicates,
          fetches,
          fetchQueue,
          languages,
          files,
          uow,
        ),
      inject: [
        CatalogProducts,
        CatalogTerms,
        PRODUCTS_REPOSITORY,
        TERMS_REPOSITORY,
        DUPLICATES_REPOSITORY,
        IMAGE_FETCHES_REPOSITORY,
        IMAGE_FETCH_QUEUE,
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
        imageUrls: ImageUrls,
      ) => new CatalogExport(products, terms, languages, imageUrls),
      inject: [PRODUCTS_REPOSITORY, TERMS_REPOSITORY, LANGUAGE_DIRECTORY, IMAGE_URLS],
    },
    ProductRequestViews,
    SellerRequestScope,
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
