import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { TransientPublisher } from '../../shared/events/transient-publisher.js';
import { CatalogImages, CatalogModule, CatalogProducts, CatalogTerms } from '../catalog/index.js';
import { OfferCatalog, OffersModule } from '../offers/index.js';
import { Languages, PlatformModule, Regions } from '../platform/index.js';
import { AdminSearchController } from './api/admin-search.controller.js';
import { SearchController } from './api/search.controller.js';
import { SearchIndexer } from './application/indexer.js';
import { SearchLexicon } from './application/lexicon.js';
import {
  CATALOG_READER,
  type CatalogReader,
  DOCUMENTS_REPOSITORY,
  type DocumentsRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  IMAGE_LINKS,
  type ImageLinks,
  LANGUAGE_LIST,
  type LanguageList,
  LEXICON_REPOSITORY,
  type LexiconRepository,
  OFFER_COPIES_REPOSITORY,
  OFFER_READER,
  type OfferCopiesRepository,
  type OfferReader,
  PRODUCT_COPIES_REPOSITORY,
  type ProductCopiesRepository,
  REBUILD_QUEUE,
  REGION_CHECK,
  type RegionCheck,
  SEARCH_REPOSITORY,
  type SearchRepository,
  TERM_COPIES_REPOSITORY,
  type TermCopiesRepository,
  TRANSIENT_EVENTS,
  type TransientEvents,
} from './application/ports.js';
import { ProductSearch } from './application/product-search.js';
import { SearchRebuild } from './application/rebuild.js';
import type { DB } from './infrastructure/database.types.js';
import { OnCatalogChanged } from './infrastructure/on-catalog-changed.js';
import { OnOfferChanged } from './infrastructure/on-offer-changed.js';
import { CatalogReaderAdapter, OfferReaderAdapter } from './infrastructure/readers.js';
import { SearchRebuildJob } from './infrastructure/search-rebuild-job.js';
import {
  KyselyDocumentsRepository,
  KyselyLexiconRepository,
  KyselyOfferCopiesRepository,
  KyselyProductCopiesRepository,
  KyselySearchRepository,
  KyselyTermCopiesRepository,
} from './infrastructure/search.repositories.js';

/**
 * Search module. Owns the `search` database schema; no other module may read its tables.
 * Owns: read copies of Catalog's terms and products and of Offers' offers, kept from their events;
 * one search document per product and language built from those copies (full-text vectors and
 * normalised names); the stop words and synonyms per language. Publishes: SearchPerformed
 * (transient), AuditRecorded. Consumes: catalog.ProductUpdated|ProductPublished|CatalogTermUpdated,
 * offers.OfferChanged. Reads Catalog (`CatalogTerms`, `CatalogProducts`, `CatalogImages`) and
 * Offers (`OfferCatalog`) only to rebuild, and Platform for the languages and governorates.
 */
@Module({
  imports: [
    DatabaseModule.forModule('search'),
    EventsModule.forModule('search'),
    CatalogModule,
    OffersModule,
    PlatformModule,
  ],
  controllers: [SearchController, AdminSearchController],
  providers: [
    {
      provide: TERM_COPIES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyTermCopiesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: PRODUCT_COPIES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyProductCopiesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: OFFER_COPIES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyOfferCopiesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: DOCUMENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyDocumentsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: SEARCH_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySearchRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: LEXICON_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyLexiconRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: LANGUAGE_LIST, useExisting: Languages },
    { provide: IMAGE_LINKS, useExisting: CatalogImages },
    { provide: REGION_CHECK, useExisting: Regions },
    { provide: TRANSIENT_EVENTS, useExisting: TransientPublisher },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: CATALOG_READER,
      useFactory: (terms: CatalogTerms, products: CatalogProducts) =>
        new CatalogReaderAdapter(terms, products),
      inject: [CatalogTerms, CatalogProducts],
    },
    {
      provide: OFFER_READER,
      useFactory: (catalog: OfferCatalog) => new OfferReaderAdapter(catalog),
      inject: [OfferCatalog],
    },
    {
      provide: SearchIndexer,
      useFactory: (
        terms: TermCopiesRepository,
        products: ProductCopiesRepository,
        offers: OfferCopiesRepository,
        documents: DocumentsRepository,
        languages: LanguageList,
        uow: UnitOfWork,
      ) => new SearchIndexer(terms, products, offers, documents, languages, uow),
      inject: [
        TERM_COPIES_REPOSITORY,
        PRODUCT_COPIES_REPOSITORY,
        OFFER_COPIES_REPOSITORY,
        DOCUMENTS_REPOSITORY,
        LANGUAGE_LIST,
        UNIT_OF_WORK,
      ],
    },
    {
      provide: SearchLexicon,
      useFactory: (
        repository: LexiconRepository,
        languages: LanguageList,
        events: EventPublisher,
        uow: UnitOfWork,
      ) => new SearchLexicon(repository, languages, events, uow),
      inject: [LEXICON_REPOSITORY, LANGUAGE_LIST, EVENT_PUBLISHER, UNIT_OF_WORK],
    },
    {
      provide: ProductSearch,
      useFactory: (
        repository: SearchRepository,
        products: ProductCopiesRepository,
        terms: TermCopiesRepository,
        lexicon: SearchLexicon,
        languages: LanguageList,
        images: ImageLinks,
        regions: RegionCheck,
        events: TransientEvents,
      ) =>
        new ProductSearch(repository, products, terms, lexicon, languages, images, regions, events),
      inject: [
        SEARCH_REPOSITORY,
        PRODUCT_COPIES_REPOSITORY,
        TERM_COPIES_REPOSITORY,
        SearchLexicon,
        LANGUAGE_LIST,
        IMAGE_LINKS,
        REGION_CHECK,
        TRANSIENT_EVENTS,
      ],
    },
    {
      provide: SearchRebuild,
      useFactory: (
        catalog: CatalogReader,
        offerReader: OfferReader,
        terms: TermCopiesRepository,
        products: ProductCopiesRepository,
        offers: OfferCopiesRepository,
        indexer: SearchIndexer,
        uow: UnitOfWork,
      ) => new SearchRebuild(catalog, offerReader, terms, products, offers, indexer, uow),
      inject: [
        CATALOG_READER,
        OFFER_READER,
        TERM_COPIES_REPOSITORY,
        PRODUCT_COPIES_REPOSITORY,
        OFFER_COPIES_REPOSITORY,
        SearchIndexer,
        UNIT_OF_WORK,
      ],
    },
    SearchRebuildJob,
    { provide: REBUILD_QUEUE, useExisting: SearchRebuildJob },
    OnCatalogChanged,
    OnOfferChanged,
  ],
  exports: [ProductSearch],
})
export class SearchModule {}
