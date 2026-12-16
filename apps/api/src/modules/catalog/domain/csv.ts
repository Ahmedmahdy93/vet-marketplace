import { type CellError, cell, textCell } from '../../../shared/csv/cells.js';

export {
  type CellError,
  cell,
  choiceCell,
  idCell,
  integerCell,
  normalizeColumn,
  rowPointer,
  splitList,
  textCell,
  UUID_PATTERN,
} from '../../../shared/csv/cells.js';

/**
 * What the catalog's CSV files share (architecture doc, "Admin editing": import and export by
 * entity id and language cover the first catalog load). A file is one kind of entity, one row
 * each; the translated fields are one column per language, `name_ar`, `name_en` and so on, so
 * the same file serves a translator who fills one language and the first load that brings both.
 * The cell helpers every import shares live in `shared/csv/cells.ts`.
 */

export const TRANSLATED_FIELDS = ['name', 'description', 'slug'] as const;
export type TranslatedField = (typeof TRANSLATED_FIELDS)[number];

/** The translated cells of one row in one language: only the cells that hold something. */
export interface RowTranslation {
  readonly name?: string | undefined;
  readonly description?: string | undefined;
  readonly slug?: string | undefined;
}

/** Language codes as `platform.languages` spells them: BCP 47 tags, lowercase. */
const LANGUAGE_SUFFIX = /^(name|description|slug)_([a-z]{2,3}(?:-[a-z0-9]{2,8})*)$/;

/** `name_en` → name in English; undefined for any other column. */
export function translatedColumn(
  column: string,
): { readonly field: TranslatedField; readonly language: string } | undefined {
  const match = LANGUAGE_SUFFIX.exec(column);
  if (match?.[1] === undefined || match[2] === undefined) return undefined;
  return { field: match[1] as TranslatedField, language: match[2] };
}

export function translatedColumnName(field: TranslatedField, language: string): string {
  return `${field}_${language}`;
}

/** The languages the file carries translated columns for, in header order. */
export function translatedLanguages(columns: readonly string[]): string[] {
  const languages: string[] = [];
  for (const column of columns) {
    const translated = translatedColumn(column);
    if (translated !== undefined && !languages.includes(translated.language)) {
      languages.push(translated.language);
    }
  }
  return languages;
}

export interface HeaderCheck {
  /** The first column the file has that this kind of file does not. */
  readonly unknown: string | undefined;
  /** The first column named twice. */
  readonly duplicate: string | undefined;
  /** The first language suffix that is not an active language. */
  readonly unknownLanguage: string | undefined;
  readonly languages: readonly string[];
}

/**
 * Checks a header against the columns this kind of file takes: the fixed ones, and the translated
 * fields with any active language as suffix. Columns are compared after `normalizeColumn`.
 */
export function checkHeader(
  columns: readonly string[],
  fixed: readonly string[],
  translated: readonly TranslatedField[],
  activeLanguages: readonly string[],
): HeaderCheck {
  const seen = new Set<string>();
  let unknown: string | undefined;
  let duplicate: string | undefined;
  let unknownLanguage: string | undefined;
  for (const column of columns) {
    if (seen.has(column)) {
      duplicate ??= column;
      continue;
    }
    seen.add(column);
    if (fixed.includes(column)) continue;
    const field = translatedColumn(column);
    if (field === undefined || !translated.includes(field.field)) {
      unknown ??= column;
    } else if (!activeLanguages.includes(field.language)) {
      unknownLanguage ??= field.language;
    }
  }
  return { unknown, duplicate, unknownLanguage, languages: translatedLanguages(columns) };
}

/** The translated cells of a row for every language the file carries, with any length errors. */
export function readTranslations(
  cells: Readonly<Record<string, string>>,
  languages: readonly string[],
  fields: readonly TranslatedField[],
  limits: Readonly<Record<TranslatedField, number>>,
  errors: CellError[],
): Record<string, RowTranslation> {
  const translations: Record<string, RowTranslation> = {};
  for (const language of languages) {
    const translation: { -readonly [K in keyof RowTranslation]: RowTranslation[K] } = {};
    let any = false;
    for (const field of fields) {
      const column = translatedColumnName(field, language);
      const value = cell(cells, column);
      if (value === '') continue;
      const text = textCell(column, value, limits[field], errors);
      if (text === undefined) continue;
      translation[field] = text;
      any = true;
    }
    if (any) translations[language] = translation;
  }
  return translations;
}

/** The column a use case's JSON pointer or error names, for errors that come back from a save. */
export function translatedColumnOfPointer(pointer: string): string | undefined {
  const match = /^\/translations\/([^/]+)\/(name|description|slug)$/u.exec(pointer);
  if (match?.[1] === undefined || match[2] === undefined) return undefined;
  return translatedColumnName(match[2] as TranslatedField, match[1]);
}
