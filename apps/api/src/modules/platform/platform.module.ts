import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Platform module. Owns the `platform` database schema; no other module may read its tables.
 * Owns: Feature switches, typed settings, regions (Egypt's governorates), languages, VAT rates per tax category, audit log.
 * Publishes: FeatureToggled.
 */
@Module({
  imports: [DatabaseModule.forModule('platform')],
})
export class PlatformModule {}
