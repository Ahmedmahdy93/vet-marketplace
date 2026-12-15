/**
 * What every CSV import screen shares: the modes, the file types the upload kinds accept, what a
 * run answers and how the API's row-and-column errors become a table. Pure, so the unit tests
 * cover it; the catalog's and the offers' screens build on it.
 */
import type { Problem } from '@/lib/api/problem';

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
