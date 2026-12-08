/**
 * The terms that describe products (see "Core tables" and "Multilingual data" in the
 * architecture doc): categories, brands, manufacturers, species, active ingredients and pack
 * units. Each has one row per language in its translation table; categories and brands also
 * have a slug per language with its history. Terms are not reference data: staff create them
 * in the admin panel or by CSV import, so Search and Analytics learn of them through events.
 */
export const TERM_KINDS = [
  'category',
  'brand',
  'manufacturer',
  'species',
  'active_ingredient',
  'pack_unit',
] as const;

export type TermKind = (typeof TERM_KINDS)[number];

/** The segment of `/v1/admin/catalog/terms/{kind}` for each kind. */
export const TERM_PATHS = [
  'categories',
  'brands',
  'manufacturers',
  'species',
  'active-ingredients',
  'pack-units',
] as const;

export type TermPath = (typeof TERM_PATHS)[number];

export interface TermKindRules {
  readonly path: TermPath;
  /** The aggregate type of the kind's events, also its name in the audit log. */
  readonly aggregateType: string;
  /** One address per language, with history: the kind has public pages. */
  readonly hasSlug: boolean;
  readonly hasDescription: boolean;
  /** Keyed by a short code that products and CSV files use, such as `dog` or `box`. */
  readonly hasCode: boolean;
  /** Two levels of categories, ordered by position among siblings. */
  readonly hasParent: boolean;
  /** Kept with a deleted_at because history points at it; otherwise deleted outright while unused. */
  readonly softDelete: boolean;
  /** A name is unique within its language, case ignored. */
  readonly uniqueName: boolean;
}

export const TERM_RULES: Readonly<Record<TermKind, TermKindRules>> = {
  category: {
    path: 'categories',
    aggregateType: 'category',
    hasSlug: true,
    hasDescription: true,
    hasCode: false,
    hasParent: true,
    softDelete: true,
    uniqueName: false,
  },
  brand: {
    path: 'brands',
    aggregateType: 'brand',
    hasSlug: true,
    hasDescription: false,
    hasCode: false,
    hasParent: false,
    softDelete: true,
    uniqueName: false,
  },
  manufacturer: {
    path: 'manufacturers',
    aggregateType: 'manufacturer',
    hasSlug: false,
    hasDescription: false,
    hasCode: false,
    hasParent: false,
    softDelete: false,
    uniqueName: true,
  },
  species: {
    path: 'species',
    aggregateType: 'species',
    hasSlug: false,
    hasDescription: false,
    hasCode: true,
    hasParent: false,
    softDelete: false,
    uniqueName: false,
  },
  active_ingredient: {
    path: 'active-ingredients',
    aggregateType: 'active_ingredient',
    hasSlug: false,
    hasDescription: false,
    hasCode: false,
    hasParent: false,
    softDelete: false,
    uniqueName: true,
  },
  pack_unit: {
    path: 'pack-units',
    aggregateType: 'pack_unit',
    hasSlug: false,
    hasDescription: false,
    hasCode: true,
    hasParent: false,
    softDelete: false,
    uniqueName: false,
  },
};

export function termKindOf(path: string): TermKind | undefined {
  return TERM_KINDS.find((kind) => TERM_RULES[kind].path === path);
}

export function isTermKind(value: string): value is TermKind {
  return (TERM_KINDS as readonly string[]).includes(value);
}

/** Codes of species and pack units: short, lowercase, stable; CSV files and filters use them. */
export const TERM_CODE_PATTERN = /^[a-z][a-z0-9_]{0,30}$/;

export interface TermTranslation {
  readonly languageCode: string;
  readonly name: string;
  /** Categories only. */
  readonly description: string | null;
  /** Categories and brands only: the current address in this language. */
  readonly slug: string | null;
}

/** A term without its translations: the row of its own table. */
export interface TermRecord {
  readonly kind: TermKind;
  readonly id: string;
  readonly code: string | null;
  readonly parentId: string | null;
  readonly level: number | null;
  readonly position: number | null;
  /** Grows with every change; numbers the term's events and is the optimistic lock. */
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly updatedBy: string | null;
  readonly deletedAt: Date | null;
}

export interface Term extends TermRecord {
  readonly translations: readonly TermTranslation[];
}

/** The key the kind's translation rows carry: the code for species and pack units, else the id. */
export function translationKey(term: TermRecord): string {
  if (TERM_RULES[term.kind].hasCode) {
    if (term.code === null) throw new Error(`${term.kind} ${term.id} has no code`);
    return term.code;
  }
  return term.id;
}

export interface TranslationInput {
  readonly name: string;
  readonly description?: string | null | undefined;
  /** Given: must be free in this language. Left out: made from the name when the row is new, kept when it exists. */
  readonly slug?: string | undefined;
}

export interface TermFields {
  readonly code?: string | undefined;
  readonly parentId?: string | null | undefined;
  readonly position?: number | undefined;
  readonly translations?: Readonly<Record<string, TranslationInput>> | undefined;
}

/** The fields the input names that terms of `kind` do not have, in the input's order. */
export function disallowedFields(kind: TermKind, input: TermFields): string[] {
  const rules = TERM_RULES[kind];
  const fields: string[] = [];
  if (!rules.hasCode && input.code !== undefined) fields.push('code');
  if (!rules.hasParent) {
    if (input.parentId !== undefined) fields.push('parentId');
    if (input.position !== undefined) fields.push('position');
  }
  for (const [language, translation] of Object.entries(input.translations ?? {})) {
    if (!rules.hasDescription && translation.description != null) {
      fields.push(`translations.${language}.description`);
    }
    if (!rules.hasSlug && translation.slug !== undefined) {
      fields.push(`translations.${language}.slug`);
    }
  }
  return fields;
}

/** The required languages the term has no row in: what the completeness badge shows. */
export function missingLanguages(term: Term, required: readonly string[]): string[] {
  return required.filter(
    (code) => !term.translations.some((translation) => translation.languageCode === code),
  );
}

export type Flat = Record<string, string | number | null>;

/** Every field of the term as one flat map, for the audit log's before and after. */
export function flattenTerm(term: Term): Flat {
  const rules = TERM_RULES[term.kind];
  const flat: Flat = {};
  if (rules.hasCode) flat.code = term.code;
  if (rules.hasParent) {
    flat.parentId = term.parentId;
    flat.position = term.position;
  }
  for (const translation of [...term.translations].sort((a, b) =>
    a.languageCode.localeCompare(b.languageCode),
  )) {
    const prefix = `translations.${translation.languageCode}`;
    flat[`${prefix}.name`] = translation.name;
    if (rules.hasDescription) flat[`${prefix}.description`] = translation.description;
    if (rules.hasSlug) flat[`${prefix}.slug`] = translation.slug;
  }
  return flat;
}

export interface TermDiff {
  readonly changedFields: string[];
  readonly before: Flat;
  readonly after: Flat;
}

/** What changed between two states of a term, as the audit log records it. */
export function diffTerms(before: Term, after: Term): TermDiff {
  const flatBefore = flattenTerm(before);
  const flatAfter = flattenTerm(after);
  const keys = [...new Set([...Object.keys(flatBefore), ...Object.keys(flatAfter)])];
  const diff: TermDiff = { changedFields: [], before: {}, after: {} };
  for (const key of keys) {
    const was = flatBefore[key] ?? null;
    const is = flatAfter[key] ?? null;
    if (was === is) continue;
    diff.changedFields.push(key);
    diff.before[key] = was;
    diff.after[key] = is;
  }
  return diff;
}

/** The payload of `catalog.CatalogTermUpdated`: the term with its text in every language. */
export function termEventPayload(term: Term, deleted: boolean): Record<string, unknown> {
  const translations: Record<string, { name: string; slug: string | null }> = {};
  for (const translation of term.translations) {
    translations[translation.languageCode] = { name: translation.name, slug: translation.slug };
  }
  return {
    kind: term.kind,
    termId: term.id,
    code: term.code,
    parentId: term.parentId,
    level: term.level,
    position: term.position,
    deleted,
    translations,
  };
}
