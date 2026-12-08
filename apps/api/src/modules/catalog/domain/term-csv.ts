import type { ErrorParams } from '@vet/contracts';
import {
  type CellError,
  cell,
  checkHeader,
  type HeaderCheck,
  idCell,
  integerCell,
  readTranslations,
  type RowTranslation,
  type TranslatedField,
  translatedColumnName,
  translatedColumnOfPointer,
} from './csv.js';
import { isValidSlug, MAX_SLUG_LENGTH } from './slug.js';
import { type Term, TERM_CODE_PATTERN, TERM_RULES, type TermKind } from './term.js';

/**
 * A terms file: one kind per file, one row per term. `id` always; `code` for species and pack
 * units; `parent` (a category by id, slug or name) and `position` for categories; then
 * `name_<lang>` for every language, `description_<lang>` for categories and `slug_<lang>` for
 * categories and brands.
 */
export const TERM_COLUMNS = ['id', 'code', 'parent', 'position'] as const;
export type TermColumn = (typeof TERM_COLUMNS)[number];

export const MAX_TERM_NAME_LENGTH = 160;
export const MAX_TERM_DESCRIPTION_LENGTH = 2000;
export const MAX_POSITION = 1_000_000;
const LIMITS = {
  name: MAX_TERM_NAME_LENGTH,
  description: MAX_TERM_DESCRIPTION_LENGTH,
  slug: MAX_SLUG_LENGTH,
} as const;

export function termColumns(kind: TermKind): TermColumn[] {
  const rules = TERM_RULES[kind];
  return TERM_COLUMNS.filter(
    (column) =>
      column === 'id' ||
      (column === 'code' && rules.hasCode) ||
      ((column === 'parent' || column === 'position') && rules.hasParent),
  );
}

export function termTranslatedFields(kind: TermKind): TranslatedField[] {
  const rules = TERM_RULES[kind];
  const fields: TranslatedField[] = ['name'];
  if (rules.hasDescription) fields.push('description');
  if (rules.hasSlug) fields.push('slug');
  return fields;
}

export function checkTermHeader(
  kind: TermKind,
  columns: readonly string[],
  activeLanguages: readonly string[],
): HeaderCheck {
  return checkHeader(columns, termColumns(kind), termTranslatedFields(kind), activeLanguages);
}

/** The header line of a terms file of this kind with these languages. */
export function termHeader(kind: TermKind, languages: readonly string[]): string[] {
  const fields = termTranslatedFields(kind);
  return [
    ...termColumns(kind),
    ...languages.flatMap((language) =>
      fields.map((field) => translatedColumnName(field, language)),
    ),
  ];
}

export interface TermRow {
  /** The row as a spreadsheet numbers it: the header is row 1. */
  readonly number: number;
  readonly blank: boolean;
  readonly errors: readonly CellError[];
  readonly id?: string | undefined;
  readonly code?: string | undefined;
  /** The parent category by id, slug or name. */
  readonly parent?: string | undefined;
  readonly position?: number | undefined;
  readonly translations: Readonly<Record<string, RowTranslation>>;
}

/** Reads one row; every cell that cannot be read adds an error and is left out. */
export function parseTermRow(
  kind: TermKind,
  number: number,
  cells: Readonly<Record<string, string>>,
  languages: readonly string[],
): TermRow {
  const errors: CellError[] = [];
  const columns = termColumns(kind);
  const value = (column: TermColumn): string =>
    columns.includes(column) ? cell(cells, column) : '';
  const translations = readTranslations(
    cells,
    languages,
    termTranslatedFields(kind),
    LIMITS,
    errors,
  );
  for (const [language, translation] of Object.entries(translations)) {
    if (translation.slug !== undefined && !isValidSlug(translation.slug)) {
      errors.push({
        column: translatedColumnName('slug', language),
        code: 'validation.invalid_format',
        params: { format: 'slug' },
      });
    }
  }
  const blank =
    columns.every((column) => value(column) === '') &&
    Object.keys(translations).length === 0 &&
    errors.length === 0;
  const id = value('id');
  const code = value('code').toLowerCase();
  const position = value('position');
  if (code !== '' && !TERM_CODE_PATTERN.test(code)) {
    errors.push({ column: 'code', code: 'validation.invalid_format', params: { format: 'code' } });
  }
  return {
    number,
    blank,
    errors,
    id: id === '' ? undefined : idCell('id', id, errors),
    code: code === '' || !TERM_CODE_PATTERN.test(code) ? undefined : code,
    parent: value('parent') || undefined,
    position:
      position === '' ? undefined : integerCell('position', position, 0, MAX_POSITION, errors),
    translations,
  };
}

/** One row of the export, in `termHeader` order. */
export function termRecord(
  kind: TermKind,
  term: Term,
  languages: readonly string[],
  parentLabel: (id: string) => string,
): string[] {
  const fields = termTranslatedFields(kind);
  const record: string[] = [];
  for (const column of termColumns(kind)) {
    switch (column) {
      case 'id':
        record.push(term.id);
        break;
      case 'code':
        record.push(term.code ?? '');
        break;
      case 'parent':
        record.push(term.parentId === null ? '' : parentLabel(term.parentId));
        break;
      case 'position':
        record.push(term.position === null ? '' : String(term.position));
        break;
    }
  }
  for (const language of languages) {
    const translation = term.translations.find((row) => row.languageCode === language);
    for (const field of fields) {
      record.push(translation?.[field] ?? '');
    }
  }
  return record;
}

const COLUMN_OF_FIELD: Readonly<Record<string, TermColumn>> = {
  code: 'code',
  parentId: 'parent',
  position: 'position',
};

/** The column a use case's JSON pointer names. */
export function termColumnOfPointer(pointer: string): string | undefined {
  const translated = translatedColumnOfPointer(pointer);
  if (translated !== undefined) return translated;
  const field = pointer.split('/')[1];
  return field === undefined ? undefined : COLUMN_OF_FIELD[field];
}

/** The column an error without pointers is about, from its code and params. */
export function termColumnOfError(code: string, params: ErrorParams): string | undefined {
  switch (code) {
    case 'common.not_found':
    case 'catalog.term_deleted':
      return 'id';
    case 'catalog.code_taken':
    case 'catalog.code_required':
      return 'code';
    case 'catalog.invalid_parent':
    case 'catalog.has_children':
      return 'parent';
    case 'catalog.slug_taken':
      return typeof params.language === 'string'
        ? translatedColumnName('slug', params.language)
        : undefined;
    case 'catalog.name_taken':
      return typeof params.language === 'string'
        ? translatedColumnName('name', params.language)
        : undefined;
    case 'catalog.unknown_reference':
    case 'catalog.ambiguous_reference':
      return typeof params.field === 'string' ? COLUMN_OF_FIELD[params.field] : undefined;
    default:
      return undefined;
  }
}
