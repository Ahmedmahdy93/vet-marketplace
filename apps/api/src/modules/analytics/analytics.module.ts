import { Module } from '@nestjs/common';

/**
 * Analytics module. Owns the `analytics` database schema; no other module may read its tables.
 * Owns: Event inbox and archive; reporting facts; daily view and search counts; first-touch attribution.
 * Publishes: none.
 */
@Module({})
export class AnalyticsModule {}
