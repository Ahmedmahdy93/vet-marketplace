import type { FeatureSwitch, FeatureSwitchKey } from '../domain/feature-switch.js';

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
