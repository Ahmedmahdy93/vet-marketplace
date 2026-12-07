import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { AdminFeaturesController } from './api/admin-features.controller.js';
import { FeaturesController } from './api/features.controller.js';
import { FeatureSwitches } from './application/feature-switches.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  FEATURE_SWITCHES_REPOSITORY,
  type FeatureSwitchesRepository,
} from './application/ports.js';
import type { DB } from './infrastructure/database.types.js';
import { KyselyFeatureSwitchesRepository } from './infrastructure/feature-switches.repository.js';

/**
 * Platform module. Owns the `platform` database schema; no other module may read its tables.
 * Owns: feature switches, typed settings, regions (Egypt's governorates), languages, VAT rates
 * per tax category, audit log. Publishes: FeatureToggled. Feature switches are built; the rest
 * follows in later milestones.
 */
@Module({
  imports: [DatabaseModule.forModule('platform'), EventsModule.forModule('platform')],
  controllers: [FeaturesController, AdminFeaturesController],
  providers: [
    {
      provide: FEATURE_SWITCHES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyFeatureSwitchesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: FeatureSwitches,
      useFactory: (switches: FeatureSwitchesRepository, uow: UnitOfWork, events: EventPublisher) =>
        new FeatureSwitches(switches, uow, events),
      inject: [FEATURE_SWITCHES_REPOSITORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
  ],
  exports: [FeatureSwitches],
})
export class PlatformModule {}
