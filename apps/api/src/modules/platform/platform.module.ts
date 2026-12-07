import { Module } from '@nestjs/common';

/**
 * Platform module. Owns the `platform` database schema; no other module may read its tables.
 * Owns: Feature switches, typed settings, regions (Egypt's governorates), languages, VAT rates per tax category, audit log.
 * Publishes: FeatureToggled.
 */
@Module({})
export class PlatformModule {}
