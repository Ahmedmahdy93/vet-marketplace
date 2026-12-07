import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Analytics module. Owns the `analytics` database schema; no other module may read its tables.
 * Owns: Event inbox and archive; reporting facts; daily view and search counts; first-touch attribution.
 * Publishes: none.
 */
@Module({
  imports: [DatabaseModule.forModule('analytics')],
})
export class AnalyticsModule {}
