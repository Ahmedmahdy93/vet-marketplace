import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  applySettingsChange,
  changedSettings,
  type PlatformSettings,
  SETTINGS_AGGREGATE_ID,
  SETTINGS_ENTITY_ID,
  type SettingsChange,
  settingsSnapshot,
} from '../domain/settings.js';
import type { EventPublisher, SettingsRepository } from './ports.js';

/**
 * The typed platform settings, a public interface of the module (see "Core tables" in the
 * architecture doc). Another module binds a port of its own to this class and reads `current()`;
 * an admin changes values through `PUT /v1/admin/settings`, and every change is a
 * `platform.AuditRecorded` event that the audit log keeps.
 */
export class Settings {
  constructor(
    private readonly settings: SettingsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  current(): Promise<PlatformSettings> {
    return this.settings.current();
  }

  /**
   * Applies `change` on top of the version the admin read; 409 `common.version_conflict` when
   * the settings moved on since. A change that alters nothing keeps the version and records nothing.
   */
  async update(
    change: SettingsChange,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<PlatformSettings> {
    return this.uow.run(async () => {
      const current = await this.settings.current();
      if (current.version !== expectedVersion) throw new DomainError('common.version_conflict');
      const fields = changedSettings(current, change);
      if (fields.length === 0) return current;
      const updated = await this.settings.update(
        applySettingsChange(current, change),
        expectedVersion,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      await this.events.publish(
        auditEvent({
          module: 'platform',
          aggregateId: SETTINGS_AGGREGATE_ID,
          sequenceNumber: updated.version,
          record: {
            action: 'settings.updated',
            entityType: 'platform.settings',
            entityId: SETTINGS_ENTITY_ID,
            changedFields: fields,
            before: settingsSnapshot(current, fields),
            after: settingsSnapshot(updated, fields),
          },
        }),
      );
      return updated;
    });
  }
}
