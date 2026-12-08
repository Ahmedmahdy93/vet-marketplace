import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { AdminAuditLogController } from './api/admin-audit-log.controller.js';
import { AdminFeaturesController } from './api/admin-features.controller.js';
import { AdminSettingsController } from './api/admin-settings.controller.js';
import { FeaturesController } from './api/features.controller.js';
import { RegionsController } from './api/regions.controller.js';
import { AuditLog } from './application/audit-log.js';
import { FeatureSwitches } from './application/feature-switches.js';
import {
  AUDIT_ENTRIES_REPOSITORY,
  type AuditEntriesRepository,
  EVENT_PUBLISHER,
  type EventPublisher,
  FEATURE_SWITCHES_REPOSITORY,
  type FeatureSwitchesRepository,
  REGIONS_REPOSITORY,
  type RegionsRepository,
  SETTINGS_REPOSITORY,
  type SettingsRepository,
} from './application/ports.js';
import { Regions } from './application/regions.js';
import { Settings } from './application/settings.js';
import { KyselyAuditEntriesRepository } from './infrastructure/audit-entries.repository.js';
import type { DB } from './infrastructure/database.types.js';
import { KyselyFeatureSwitchesRepository } from './infrastructure/feature-switches.repository.js';
import { OnAuditRecorded } from './infrastructure/on-audit-recorded.js';
import { KyselyRegionsRepository } from './infrastructure/regions.repository.js';
import { KyselySettingsRepository } from './infrastructure/settings.repository.js';

/**
 * Platform module. Owns the `platform` database schema; no other module may read its tables.
 * Owns: feature switches, typed settings, regions (Egypt's governorates), languages, VAT rates
 * per tax category, audit log. Publishes: FeatureToggled, AuditRecorded. Consumes every module's
 * AuditRecorded into the audit log. VAT rates follow with the catalog's tax categories.
 */
@Module({
  imports: [DatabaseModule.forModule('platform'), EventsModule.forModule('platform')],
  controllers: [
    FeaturesController,
    AdminFeaturesController,
    AdminSettingsController,
    AdminAuditLogController,
    RegionsController,
  ],
  providers: [
    {
      provide: FEATURE_SWITCHES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyFeatureSwitchesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: REGIONS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyRegionsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: SETTINGS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySettingsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: AUDIT_ENTRIES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyAuditEntriesRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: Regions,
      useFactory: (regions: RegionsRepository) => new Regions(regions),
      inject: [REGIONS_REPOSITORY],
    },
    {
      provide: FeatureSwitches,
      useFactory: (switches: FeatureSwitchesRepository, uow: UnitOfWork, events: EventPublisher) =>
        new FeatureSwitches(switches, uow, events),
      inject: [FEATURE_SWITCHES_REPOSITORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: Settings,
      useFactory: (settings: SettingsRepository, uow: UnitOfWork, events: EventPublisher) =>
        new Settings(settings, uow, events),
      inject: [SETTINGS_REPOSITORY, UNIT_OF_WORK, EVENT_PUBLISHER],
    },
    {
      provide: AuditLog,
      useFactory: (entries: AuditEntriesRepository) => new AuditLog(entries),
      inject: [AUDIT_ENTRIES_REPOSITORY],
    },
    OnAuditRecorded,
  ],
  exports: [FeatureSwitches, Regions, Settings],
})
export class PlatformModule {}
