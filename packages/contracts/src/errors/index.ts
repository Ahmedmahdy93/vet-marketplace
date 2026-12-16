import type { Catalog, CodesOf, ErrorDefinition, ErrorParams, ParamsOf } from './definition.js';
import { analytics } from './analytics.js';
import { catalog } from './catalog.js';
import { checkout } from './checkout.js';
import { claims } from './claims.js';
import { common } from './common.js';
import { commission } from './commission.js';
import { identity } from './identity.js';
import { notifications } from './notifications.js';
import { offers } from './offers.js';
import { orders } from './orders.js';
import { organizations } from './organizations.js';
import { payments } from './payments.js';
import { platform } from './platform.js';
import { quotes } from './quotes.js';
import { search } from './search.js';
import { sellers } from './sellers.js';
import { uploads } from './uploads.js';

/**
 * Every catalog, keyed by its prefix. A module adds its own file next to common.ts and one
 * line here; the ErrorCode union, the message files and the API filter follow from it.
 */
export const catalogs = {
  analytics,
  catalog,
  checkout,
  claims,
  common,
  commission,
  identity,
  notifications,
  offers,
  orders,
  organizations,
  payments,
  platform,
  quotes,
  search,
  sellers,
  uploads,
} as const satisfies Record<string, Catalog>;

export type CatalogPrefix = keyof typeof catalogs;

/** The one union of every error code in the system, such as `common.not_found`. */
export type ErrorCode = {
  [M in CatalogPrefix]: CodesOf<M, (typeof catalogs)[M]>;
}[CatalogPrefix];

type Split<C extends string> = C extends `${infer M}.${infer R}` ? [M, R] : never;

/** The typed params of one code, from its `def<...>()`. */
export type ParamsFor<C extends ErrorCode> =
  Split<C> extends [infer M extends CatalogPrefix, infer R extends string]
    ? R extends keyof (typeof catalogs)[M]
      ? ParamsOf<(typeof catalogs)[M], R>
      : never
    : never;

/** Every code as a plain list, for messages checks and OpenAPI. */
export const ERROR_CODES: readonly ErrorCode[] = Object.entries(catalogs).flatMap(
  ([prefix, catalog]) => Object.keys(catalog).map((reason) => `${prefix}.${reason}` as ErrorCode),
);

export function isErrorCode(value: string): value is ErrorCode {
  const dot = value.indexOf('.');
  if (dot <= 0) return false;
  const prefix = value.slice(0, dot);
  const reason = value.slice(dot + 1);
  if (!Object.hasOwn(catalogs, prefix)) return false;
  const catalog: Catalog = catalogs[prefix as CatalogPrefix];
  return Object.hasOwn(catalog, reason);
}

/** The definition behind a code: its HTTP status. */
export function errorDefinition(code: ErrorCode): ErrorDefinition<ErrorParams> {
  const dot = code.indexOf('.');
  const catalog: Catalog = catalogs[code.slice(0, dot) as CatalogPrefix];
  const definition = catalog[code.slice(dot + 1)];
  if (!definition) throw new Error(`Unknown error code ${code}`);
  return definition;
}

export { def } from './definition.js';
export type {
  ErrorDefinition,
  ErrorParams,
  ErrorParamValue,
  HttpErrorStatus,
  NoParams,
} from './definition.js';
export { common } from './common.js';
export { DomainError, type DomainErrorItem } from './domain-error.js';
export { isValidationIssueCode, validationIssues } from './validation.js';
export type { ValidationIssueCode, ValidationIssueReason } from './validation.js';
