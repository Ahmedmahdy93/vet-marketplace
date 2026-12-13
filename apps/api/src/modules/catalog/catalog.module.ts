import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { Languages, PlatformModule } from '../platform/index.js';
import { AdminTermsController } from './api/admin-terms.controller.js';
import { CatalogController } from './api/catalog.controller.js';
import { LaunchTerms } from './application/launch-terms.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  LANGUAGE_DIRECTORY,
  type LanguageDirectory,
  TERMS_REPOSITORY,
  type TermsRepository,
} from './application/ports.js';
import { CatalogTerms } from './application/terms.js';
import type { DB } from './infrastructure/database.types.js';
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
  controllers: [AdminTermsController, CatalogController],
  providers: [
    {
      provide: TERMS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyTermsRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: LANGUAGE_DIRECTORY, useExisting: Languages },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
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
  ],
  exports: [CatalogTerms],
})
export class CatalogModule {}
