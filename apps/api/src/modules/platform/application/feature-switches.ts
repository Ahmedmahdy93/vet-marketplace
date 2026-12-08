import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  FEATURE_SWITCH_KEYS,
  type FeatureSwitch,
  type FeatureSwitchKey,
} from '../domain/feature-switch.js';
import type { EventPublisher, FeatureSwitchesRepository } from './ports.js';

/**
 * Feature switches, the Platform module's first public interface (see "Extensibility" in the
 * architecture doc). Another module binds a port of its own to this class and asks
 * `assertEnabled` before the work behind a switch; staff flip switches through
 * `/v1/admin/features`, and every flip is a `platform.FeatureToggled` event and an audit entry.
 */
export class FeatureSwitches {
  constructor(
    private readonly switches: FeatureSwitchesRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** A switch missing from the table counts as off. */
  async isEnabled(key: FeatureSwitchKey): Promise<boolean> {
    const found = await this.switches.find(key);
    return found?.enabled ?? false;
  }

  /** Throws `platform.feature_disabled` (403) when the switch is off. */
  async assertEnabled(key: FeatureSwitchKey): Promise<void> {
    if (!(await this.isEnabled(key))) {
      throw new DomainError('platform.feature_disabled', { feature: key });
    }
  }

  list(): Promise<readonly FeatureSwitch[]> {
    return this.switches.all();
  }

  /** Every known switch and whether it is on, for clients. */
  async snapshot(): Promise<Record<FeatureSwitchKey, boolean>> {
    const all = await this.switches.all();
    const snapshot = {} as Record<FeatureSwitchKey, boolean>;
    for (const key of FEATURE_SWITCH_KEYS) {
      snapshot[key] = all.find((found) => found.key === key)?.enabled ?? false;
    }
    return snapshot;
  }

  /** Flips a switch; a no-op, with no event, when it already has that value. */
  async set(
    key: FeatureSwitchKey,
    enabled: boolean,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<FeatureSwitch> {
    return this.uow.run(async () => {
      const current = await this.switches.find(key);
      if (current === undefined) throw new DomainError('common.not_found');
      if (current.enabled === enabled) return current;
      const changed = await this.switches.set(key, enabled, actorUserId, now);
      await this.events.publish({
        type: 'platform.FeatureToggled',
        aggregateType: 'feature_switch',
        aggregateId: changed.id,
        sequenceNumber: changed.version,
        payload: { key, enabled },
      });
      await this.events.publish(
        auditEvent({
          module: 'platform',
          aggregateId: changed.id,
          sequenceNumber: changed.version,
          record: {
            action: 'feature_switch.toggled',
            entityType: 'platform.feature_switch',
            entityId: key,
            changedFields: ['enabled'],
            before: { enabled: current.enabled },
            after: { enabled },
          },
        }),
      );
      return changed;
    });
  }
}
