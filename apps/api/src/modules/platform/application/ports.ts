import type { FeatureSwitch, FeatureSwitchKey } from '../domain/feature-switch.js';
import type { RegionName } from '../domain/region.js';

export interface FeatureSwitchesRepository {
  all(): Promise<readonly FeatureSwitch[]>;
  find(key: FeatureSwitchKey): Promise<FeatureSwitch | undefined>;
  /** Sets the value and bumps `version`. */
  set(
    key: FeatureSwitchKey,
    enabled: boolean,
    updatedBy: string,
    now: Date,
  ): Promise<FeatureSwitch>;
}
export const FEATURE_SWITCHES_REPOSITORY = Symbol('FeatureSwitchesRepository');

/** The module's outbox, behind a port. */
export interface EventPublisher {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly sequenceNumber: number;
    readonly payload: Record<string, unknown>;
  }): Promise<string>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

export interface RegionsRepository {
  /** Active regions with their name in `language`. Reference data carries every language. */
  listActive(language: string): Promise<readonly RegionName[]>;
  isActive(code: string): Promise<boolean>;
}
export const REGIONS_REPOSITORY = Symbol('RegionsRepository');
