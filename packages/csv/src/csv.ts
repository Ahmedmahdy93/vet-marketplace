/**
 * CSV as RFC 4180 defines it, with what spreadsheets do in practice: a UTF-8 byte order mark, any
 * line end, a comma, semicolon or tab between fields, and quotes around fields that hold the
 * delimiter, a quote or a line break (a quote inside is doubled). Staff open these files in Excel
 * and Google Sheets, so the writer guards cells a spreadsheet would run as a formula, and the
 * parser undoes that.
 */

export type Delimiter = ',' | ';' | '\t';

export const DELIMITERS: readonly Delimiter[] = [',', ';', '\t'];

const BYTE_ORDER_MARK = '﻿';
const QUOTE = '"';
const FORMULA_GUARD = "'";
/** What a spreadsheet reads as the start of a formula (OWASP, "CSV injection"). */
const FORMULA_STARTS = new Set(['=', '+', '-', '@', '\t', '\r']);

export interface ParseOptions {
  /** Left out: detected from the first line. */
  readonly delimiter?: Delimiter | undefined;
  /** Take the writer's apostrophe off a guarded cell. On by default. */
  readonly guardFormulas?: boolean | undefined;
}

export interface FormatOptions {
  readonly delimiter?: Delimiter | undefined;
  /** Start with a UTF-8 byte order mark, which Excel needs to read Arabic. On by default. */
  readonly byteOrderMark?: boolean | undefined;
  /** Put an apostrophe in front of a cell a spreadsheet would run as a formula. On by default. */
  readonly guardFormulas?: boolean | undefined;
}

export interface CsvTable {
  /** The header line, trimmed. */
  readonly columns: readonly string[];
  /** One object per record, keyed by column; a short record leaves the rest empty, a long one drops the extra cells. */
  readonly rows: readonly Readonly<Record<string, string>>[];
}

/** A file this parser cannot read; `line` counts from 1. */
export class CsvSyntaxError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(`Line ${String(line)}: ${message}`);
    this.name = 'CsvSyntaxError';
  }
}

/** Prefixes a cell a spreadsheet would run as a formula with an apostrophe. */
export function guardFormula(cell: string): string {
  const first = cell.charAt(0);
  return FORMULA_STARTS.has(first) ? `${FORMULA_GUARD}${cell}` : cell;
}

/** The inverse of `guardFormula`: takes one guarding apostrophe off. */
export function unguardFormula(cell: string): string {
  return cell.startsWith(FORMULA_GUARD) && FORMULA_STARTS.has(cell.charAt(1))
    ? cell.slice(1)
    : cell;
}

/** The delimiter that appears most on the first line, outside quotes; a comma when none does. */
export function detectDelimiter(text: string): Delimiter {
  const counts = new Map<Delimiter, number>(DELIMITERS.map((delimiter) => [delimiter, 0]));
  let inQuotes = false;
  for (const character of text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text) {
    if (character === QUOTE) {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (character === '\n' || character === '\r') break;
    const count = counts.get(character as Delimiter);
    if (count !== undefined) counts.set(character as Delimiter, count + 1);
  }
  let best: Delimiter = ',';
  let most = 0;
  for (const delimiter of DELIMITERS) {
    const count = counts.get(delimiter) ?? 0;
    if (count > most) {
      best = delimiter;
      most = count;
    }
  }
  return best;
}

/**
 * Every record as its cells. Blank lines are skipped; a line that ends the file without a line
 * break still counts. Throws `CsvSyntaxError` on a quote that never closes or text after a
 * closing quote.
 */
export function parseCsv(text: string, options: ParseOptions = {}): string[][] {
  const input = text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text;
  const delimiter = options.delimiter ?? detectDelimiter(input);
  const unguard = options.guardFormulas ?? true;
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  let inQuotes = false;
  let line = 1;

  const endCell = (): void => {
    record.push(unguard ? unguardFormula(cell) : cell);
    cell = '';
    quoted = false;
  };
  const endRecord = (): void => {
    endCell();
    if (record.length > 1 || record[0] !== '') records.push(record);
    record = [];
  };

  for (let i = 0; i < input.length; i++) {
    const character = input.charAt(i);
    if (inQuotes) {
      if (character === QUOTE) {
        if (input.charAt(i + 1) === QUOTE) {
          cell += QUOTE;
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (character === '\n') line++;
        cell += character;
      }
      continue;
    }
    if (character === QUOTE) {
      if (cell !== '' || quoted) {
        throw new CsvSyntaxError(line, 'a quote may only open or close a whole cell');
      }
      inQuotes = true;
      quoted = true;
    } else if (character === delimiter) {
      endCell();
    } else if (character === '\r' || character === '\n') {
      endRecord();
      if (character === '\r' && input.charAt(i + 1) === '\n') i++;
      line++;
    } else if (quoted) {
      throw new CsvSyntaxError(line, 'text after a closing quote');
    } else {
      cell += character;
    }
  }
  if (inQuotes) throw new CsvSyntaxError(line, 'a quote that never closes');
  if (cell !== '' || quoted || record.length > 0) endRecord();
  return records;
}

/** The records of a file with a header line, keyed by column. Columns are trimmed, cells are not. */
export function parseCsvTable(text: string, options: ParseOptions = {}): CsvTable {
  const [header, ...records] = parseCsv(text, options);
  if (header === undefined) return { columns: [], rows: [] };
  const columns = header.map((column) => column.trim());
  const rows = records.map((record) => {
    const row: Record<string, string> = {};
    columns.forEach((column, index) => {
      row[column] = record[index] ?? '';
    });
    return row;
  });
  return { columns, rows };
}

function formatCell(cell: string, delimiter: Delimiter, guard: boolean): string {
  const value = guard ? guardFormula(cell) : cell;
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes(QUOTE) ||
    value.includes('\n') ||
    value.includes('\r') ||
    value.startsWith(' ') ||
    value.endsWith(' ');
  return needsQuotes ? `${QUOTE}${value.replaceAll(QUOTE, QUOTE + QUOTE)}${QUOTE}` : value;
}

/** The file for these records: CRLF line ends, a byte order mark, quotes only where needed. */
export function formatCsv(
  records: readonly (readonly string[])[],
  options: FormatOptions = {},
): string {
  const delimiter = options.delimiter ?? ',';
  const guard = options.guardFormulas ?? true;
  const body = records
    .map((record) => record.map((cell) => formatCell(cell, delimiter, guard)).join(delimiter))
    .map((line) => `${line}\r\n`)
    .join('');
  return (options.byteOrderMark ?? true) ? `${BYTE_ORDER_MARK}${body}` : body;
}
