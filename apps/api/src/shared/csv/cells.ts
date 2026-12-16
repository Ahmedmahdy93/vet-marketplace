import type { ErrorCode, ErrorParams, ValidationIssueCode } from '@vet/contracts';
import { CsvSyntaxError, parseCsv } from '@vet/csv';
import { normalizeText } from '@vet/i18n';

/**
 * What every CSV import shares (architecture doc, "Admin editing": files go out, get edited in a
 * spreadsheet and come back): how a header and a cell are read, the cell checks that answer a
 * value or add an error, and where the problem details point. Which columns a file takes, and
 * the error codes a module answers with, stay with the module.
 */

/** `validate` runs every row and changes nothing; `apply` writes them all, or nothing when any row fails. */
export const IMPORT_MODES = ['apply', 'validate'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

/** A cell, or a whole row, the import cannot take. */
export interface CellError {
  /** The column, or undefined for the row as a whole. */
  readonly column: string | undefined;
  readonly code: ValidationIssueCode | ErrorCode;
  readonly params?: ErrorParams | undefined;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A header cell as the import reads it: trimmed, lowercase, spaces and hyphens as underscores. */
export function normalizeColumn(header: string): string {
  return header
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s-]+/gu, '_');
}

/** A cell as the import reads it: trimmed, NFC, Western digits (as the API normalises request text). */
export function cell(cells: Readonly<Record<string, string>>, column: string): string {
  return normalizeText(cells[column] ?? '').trim();
}

/** The cells of one record by column name, for the row parsers. */
export function cellsOf(
  columns: readonly string[],
  record: readonly string[],
): Record<string, string> {
  return Object.fromEntries(columns.map((column, at) => [column, record[at] ?? '']));
}

/** The items of a list cell, such as `dog; cat`, trimmed and without empty ones. */
export function splitList(value: string, separators = /[;|,]/u): string[] {
  return value
    .split(separators)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** A whole number within bounds, or undefined with an error for anything else. */
export function integerCell(
  column: string,
  value: string,
  min: number,
  max: number,
  errors: CellError[],
): number | undefined {
  if (!/^[0-9]{1,9}$/u.test(value)) {
    errors.push({ column, code: 'validation.invalid_format', params: { format: 'integer' } });
    return undefined;
  }
  const number = Number.parseInt(value, 10);
  if (number < min) {
    errors.push({ column, code: 'validation.too_small', params: { minimum: min } });
    return undefined;
  }
  if (number > max) {
    errors.push({ column, code: 'validation.too_big', params: { maximum: max } });
    return undefined;
  }
  return number;
}

/** A value from a fixed list, or undefined with an error. */
export function choiceCell<T extends string>(
  column: string,
  value: string,
  choices: readonly T[],
  errors: CellError[],
): T | undefined {
  const lower = value.toLowerCase();
  if ((choices as readonly string[]).includes(lower)) return lower as T;
  errors.push({ column, code: 'validation.invalid_value' });
  return undefined;
}

/** A uuid, or undefined with an error. */
export function idCell(column: string, value: string, errors: CellError[]): string | undefined {
  if (UUID_PATTERN.test(value)) return value.toLowerCase();
  errors.push({ column, code: 'validation.invalid_format', params: { format: 'uuid' } });
  return undefined;
}

/** Text no longer than `max`, or undefined with an error. */
export function textCell(
  column: string,
  value: string,
  max: number,
  errors: CellError[],
): string | undefined {
  if (Array.from(value).length <= max) return value;
  errors.push({ column, code: 'validation.too_big', params: { maximum: max } });
  return undefined;
}

/** A calendar day as `YYYY-MM-DD` that exists, or undefined with an error. */
export function dateCell(column: string, value: string, errors: CellError[]): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  const day = match === null ? Number.NaN : Date.parse(`${value}T00:00:00Z`);
  if (!Number.isNaN(day) && new Date(day).toISOString().startsWith(value)) return value;
  errors.push({ column, code: 'validation.invalid_format', params: { format: 'date' } });
  return undefined;
}

/** `/rows/<row>/<column>`: where the problem details point for a cell; the row alone when the column is unknown. */
export function rowPointer(row: number, column: string | undefined): string {
  return column === undefined ? `/rows/${String(row)}` : `/rows/${String(row)}/${column}`;
}

/** The first column named twice, and the first one the file's kind does not take; both undefined for a good header. */
export function checkColumns(
  columns: readonly string[],
  known: readonly string[],
): { readonly duplicate: string | undefined; readonly unknown: string | undefined } {
  const seen = new Set<string>();
  let duplicate: string | undefined;
  let unknown: string | undefined;
  for (const column of columns) {
    if (seen.has(column)) duplicate ??= column;
    seen.add(column);
    if (!known.includes(column)) unknown ??= column;
  }
  return { duplicate, unknown };
}

export type CsvTableFailure = 'unreadable' | 'empty' | 'too_large';

/** Why a file could not be read as a table; the module turns the reason into its own error code. */
export class CsvTableError extends Error {
  constructor(readonly reason: CsvTableFailure) {
    super(`CSV file ${reason}`);
    this.name = 'CsvTableError';
  }
}

export interface CsvTable {
  /** The header, each column through `normalizeColumn`. */
  readonly columns: readonly string[];
  /** The rows after the header, as the file has them. */
  readonly records: readonly (readonly string[])[];
}

/** A file as an import reads it: UTF-8, a header line, at most `maxRows` rows after it. */
export function readTable(bytes: Uint8Array, maxRows: number): CsvTable {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new CsvTableError('unreadable');
  }
  let records: string[][];
  try {
    records = parseCsv(text);
  } catch (error) {
    if (error instanceof CsvSyntaxError) throw new CsvTableError('unreadable');
    throw error;
  }
  const [header, ...rest] = records;
  if (header === undefined) throw new CsvTableError('empty');
  if (rest.length > maxRows) throw new CsvTableError('too_large');
  return { columns: header.map(normalizeColumn), records: rest };
}
