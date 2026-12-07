import { Module } from '@nestjs/common';

/**
 * Notifications module. Owns the `notifications` database schema; no other module may read its tables.
 * Owns: SMS, WhatsApp, email, later push; templates with one translation row per language; deliveries.
 * Publishes: none.
 */
@Module({})
export class NotificationsModule {}
