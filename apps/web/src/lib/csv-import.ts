/**
 * What every CSV import screen shares: the modes, the file types the upload kinds accept, what a
 * run answers and how the API's row-and-column errors become a table. Pure, so the unit tests
 * cover it; the catalog's and the offers' screens build on it.
 */
import type { Problem, ProblemError } from '@/lib/api/problem';

export const IMPORT_MODES = ['validate', 'apply'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];
export const isImportMode = (value: unknown): value is ImportMode =>
  typeof value === 'string' && (IMPORT_MODES as readonly string[]).includes(value);

/** What the CSV upload kinds accept: browsers report a .csv file in any of these ways. */
export const CSV_TYPES = ['text/csv', 'application/vnd.ms-excel', 'text/plain'] as const;
export const MAX_IMPORT_BYTES = 20 * 1_048_576;

/** A file's type for the upload policy: a .csv reported oddly, or not at all, is sent as text/csv. */
export const csvContentType = (type: string): string =>
  (CSV_TYPES as readonly string[]).includes(type) ? type : 'text/csv';

/** What the action that runs an import answers: the API's result, or its problem for the screen. */
export type ImportOutcome<R> =
  { readonly ok: true; readonly result: R } | { readonly ok: false; readonly problem: Problem };

export interface ImportError {
  /** As a spreadsheet numbers it: the header is row 1. Absent for a problem with the whole file. */
  readonly row: number | undefined;
  readonly column: string | undefined;
  readonly code: string;
  readonly message: string;
}

const ROW_POINTER = /^\/rows\/(\d+)(?:\/([^/]+))?$/;

/** The API's `errors[]` (or a result's `warnings[]`) as table rows, by row then column; items without a row come last. */
export function importRows(items: readonly ProblemError[]): ImportError[] {
  const errors = items.map((error) => {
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

export const importErrors = (problem: Problem): ImportError[] => importRows(problem.errors ?? []);

// Column mapping: a supplier's sheet rarely spells the template's header

/** A header as a key for matching: lowercase, letters and digits only, groups joined by one underscore. */
export const normalizeColumn = (name: string): string =>
  name
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');

/** The file's column that feeds each of the template's columns; absent when none does. */
export type ColumnMapping = Readonly<Record<string, string | undefined>>;

/**
 * Pairs each expected column with the file's column of the same name, spaces, case and
 * punctuation aside ("Name (AR)" feeds `name_ar`); an expected column no file column matches
 * stays unmapped for the person to choose.
 */
export function matchColumns(expected: readonly string[], found: readonly string[]): ColumnMapping {
  const byKey = new Map<string, string>();
  for (const column of found) {
    const key = normalizeColumn(column);
    if (key !== '' && !byKey.has(key)) byKey.set(key, column);
  }
  const mapping: Record<string, string | undefined> = {};
  for (const column of expected) mapping[column] = byKey.get(normalizeColumn(column));
  return mapping;
}

/** Whether the file can go as it is: it has columns, every one is a template column spelled exactly, none twice. */
export function headerMatches(expected: readonly string[], found: readonly string[]): boolean {
  if (found.length === 0) return false;
  const seen = new Set<string>();
  for (const column of found) {
    if (!expected.includes(column) || seen.has(column)) return false;
    seen.add(column);
  }
  return true;
}

/**
 * The file again with the template's header: each expected column takes its mapped file column,
 * an unmapped one is left out (the API treats a missing column as unchanged, or asks for it), and
 * a file column nothing maps to is dropped. The first record is the header.
 */
export function remapTable(
  rows: readonly Readonly<Record<string, string>>[],
  expected: readonly string[],
  mapping: ColumnMapping,
): string[][] {
  const columns = expected.filter((column) => mapping[column] !== undefined);
  return [
    [...columns],
    ...rows.map((row) => columns.map((column) => row[mapping[column] ?? ''] ?? '')),
  ];
}
