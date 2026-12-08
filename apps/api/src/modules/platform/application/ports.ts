import type { Percent } from '@vet/money';
import type { FeatureSwitch, FeatureSwitchKey } from '../domain/feature-switch.js';
import type { PlatformLanguage } from '../domain/language.js';
import type { AuditEntry, AuditFilter } from '../domain/audit-entry.js';
import type { RegionName } from '../domain/region.js';
import type { PlatformSettings, SettingsValues } from '../domain/settings.js';
import type { TaxCategory, TaxRate } from '../domain/tax-rate.js';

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

export interface SettingsRepository {
  current(): Promise<PlatformSettings>;
  /** Writes `values` if the row still has `expectedVersion`, bumping it; undefined when it moved on. */
  update(
    values: SettingsValues,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<PlatformSettings | undefined>;
}
export const SETTINGS_REPOSITORY = Symbol('SettingsRepository');

export interface AuditEntriesRepository {
  /** A second insert of the same id changes nothing (an event delivered twice). */
  insert(entry: AuditEntry): Promise<void>;
  /** Newest first, at most `limit`; with `before`, only entries older than that id. */
  list(filter: AuditFilter, limit: number, before?: string): Promise<readonly AuditEntry[]>;
}
export const AUDIT_ENTRIES_REPOSITORY = Symbol('AuditEntriesRepository');

export interface LanguagesRepository {
  /** Every language, active or not. */
  all(): Promise<readonly PlatformLanguage[]>;
}
export const LANGUAGES_REPOSITORY = Symbol('LanguagesRepository');

export interface NewTaxRate {
  readonly taxCategory: TaxCategory;
  readonly vatPercent: Percent;
  readonly startsAt: string;
  readonly createdBy: string;
}

export interface TaxRatesRepository {
  /** Every period, by category then start. */
  list(): Promise<readonly TaxRate[]>;
  insert(rate: NewTaxRate): Promise<TaxRate>;
  /** Ends the period `id` on `endsAt`, the day the next one starts. */
  endPeriod(id: string, endsAt: string): Promise<void>;
}
export const TAX_RATES_REPOSITORY = Symbol('TaxRatesRepository');
