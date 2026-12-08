/**
 * Public interface of the Platform module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { PlatformModule } from './platform.module.js';
export { FeatureSwitches } from './application/feature-switches.js';
export { FEATURE_SWITCH_KEYS, type FeatureSwitchKey } from './domain/feature-switch.js';
export { Regions } from './application/regions.js';
export type { RegionName } from './domain/region.js';
export { Settings } from './application/settings.js';
export type { PlatformSettings } from './domain/settings.js';
export { Languages } from './application/languages.js';
export type { LanguageSnapshot, PlatformLanguage } from './domain/language.js';
export { TaxRates } from './application/tax-rates.js';
export { TAX_CATEGORIES, type TaxCategory, type TaxRate } from './domain/tax-rate.js';
