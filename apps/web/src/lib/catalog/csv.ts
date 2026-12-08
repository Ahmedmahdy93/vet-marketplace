/**
 * Pure helpers for the staff CSV screens: the import targets, the export links and how the API's
 * row-and-column errors become a table. Mirrors `modules/catalog/api/schemas.ts`; the API is the judge.
 */
import type { Problem } from '@/lib/api/problem';
import type { components, paths } from '@/lib/api/schema';
import {
  catalogPath,
  isProductStatus,
  isTermKind,
  KIND_KEYS,
  type ProductFilter,
  TERM_KINDS,
} from './forms';

export type ImportResult = components['schemas']['CatalogImportResult'];
export type ImportMode = ImportResult['mode'];
export type ProductExportQuery = NonNullable<
  paths['/v1/admin/catalog/exports/products']['get']['parameters']['query']
>;
export type TermExportQuery = NonNullable<
  paths['/v1/admin/catalog/exports/terms/{kind}']['get']['parameters']['query']
>;

export const IMPORT_MODES = ['validate', 'apply'] as const satisfies readonly ImportMode[];
export const isImportMode = (value: unknown): value is ImportMode =>
  typeof value === 'string' && (IMPORT_MODES as readonly string[]).includes(value);

/** Products, or one kind of term; the path names of the API's routes. */
export const IMPORT_TARGETS = ['products', ...TERM_KINDS] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];
export const isImportTarget = (value: unknown): value is ImportTarget =>
  value === 'products' || isTermKind(value);

/** Message keys per target (ICU select keys cannot hold a hyphen). */
export const TARGET_KEYS = { products: 'products', ...KIND_KEYS } as const satisfies Record<
  ImportTarget,
  string
>;

/** What the `catalog_import` upload kind accepts: browsers report a .csv file in any of these ways. */
export const CSV_TYPES = ['text/csv', 'application/vnd.ms-excel', 'text/plain'] as const;
export const MAX_IMPORT_BYTES = 20 * 1_048_576;
export const MAX_IMPORT_ROWS = 5000;

/** A file's type for the upload policy: a .csv reported oddly, or not at all, is sent as text/csv. */
export const csvContentType = (type: string): string =>
  (CSV_TYPES as readonly string[]).includes(type) ? type : 'text/csv';

export const importsPath = (): string => catalogPath('/imports');

const withQuery = (path: string, entries: Readonly<Record<string, string | undefined>>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

/** The web route that streams the API's CSV to the browser, with the user's own session. */
export function exportPath(
  target: ImportTarget,
  query: Readonly<Record<string, string | undefined>> = {},
): string {
  const path =
    target === 'products'
      ? catalogPath('/exports/products')
      : catalogPath(`/exports/terms/${target}`);
  return withQuery(path, query);
}

/** The header-only file to fill in. */
export const templateHref = (target: ImportTarget): string =>
  exportPath(target, { template: 'true' });

/** The product list's filters that the export understands; the page cursor stays behind. */
export function productExportQuery(filter: ProductFilter): Record<string, string | undefined> {
  return {
    status: filter.status,
    categoryId: filter.categoryId,
    brandId: filter.brandId,
    missingLanguage: filter.missingLanguage,
    q: filter.q,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LANGUAGE_CODE = /^[a-z]{2}$/;
const LANGUAGE_LIST = /^[a-z]{2}(,[a-z]{2})*$/;
const TERM_CODE = /^[a-z][a-z0-9_]{0,30}$/;

const uuidIn = (params: URLSearchParams, key: string): string | undefined => {
  const value = params.get(key)?.trim() ?? '';
  return UUID.test(value) ? value.toLowerCase() : undefined;
};

const shared = (params: URLSearchParams): TermExportQuery => {
  const languages = params.get('languages')?.trim() ?? '';
  return {
    ...(LANGUAGE_LIST.test(languages) && { languages }),
    ...(params.get('template') === 'true' && { template: 'true' as const }),
  };
};

/** The export parameters of the browser's request that the API knows; the rest is dropped. */
export function productExportParams(params: URLSearchParams): ProductExportQuery {
  const status = params.get('status') ?? '';
  const speciesCode = params.get('speciesCode')?.trim() ?? '';
  const missingLanguage = params.get('missingLanguage')?.trim() ?? '';
  const q = params.get('q')?.trim().slice(0, 80) ?? '';
  const categoryId = uuidIn(params, 'categoryId');
  const brandId = uuidIn(params, 'brandId');
  const manufacturerId = uuidIn(params, 'manufacturerId');
  return {
    ...(isProductStatus(status) && { status }),
    ...(categoryId !== undefined && { categoryId }),
    ...(brandId !== undefined && { brandId }),
    ...(manufacturerId !== undefined && { manufacturerId }),
    ...(TERM_CODE.test(speciesCode) && { speciesCode }),
    ...(LANGUAGE_CODE.test(missingLanguage) && { missingLanguage }),
    ...(q !== '' && { q }),
    ...shared(params),
  };
}

export const termExportParams = (params: URLSearchParams): TermExportQuery => shared(params);

export interface ImportError {
  /** As a spreadsheet numbers it: the header is row 1. Absent for a problem with the whole file. */
  readonly row: number | undefined;
  readonly column: string | undefined;
  readonly code: string;
  readonly message: string;
}

const ROW_POINTER = /^\/rows\/(\d+)(?:\/([^/]+))?$/;

export const isImportInvalid = (problem: Problem): boolean =>
  problem.code === 'catalog.import_invalid';

/** The API's `errors[]` as table rows, by row then column; problems without a row come last. */
export function importErrors(problem: Problem): ImportError[] {
  const errors = (problem.errors ?? []).map((error) => {
    const match = error.pointer === undefined ? null : ROW_POINTER.exec(error.pointer);
    const row = match?.[1] === undefined ? undefined : Number(match[1]);
    return { row, column: match?.[2], code: error.code, message: error.detail };
  });
  return errors.sort(
    (a, b) =>
      (a.row ?? Number.POSITIVE_INFINITY) - (b.row ?? Number.POSITIVE_INFINITY) ||
      (a.column ?? '').localeCompare(b.column ?? ''),
  );
}
