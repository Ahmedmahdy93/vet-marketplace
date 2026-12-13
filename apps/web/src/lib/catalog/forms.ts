/**
 * Pure helpers for the staff catalog editor: its paths, what each kind of term has, how the forms
 * turn into API bodies, the list filters and the words for a product's completeness. Nothing here
 * touches Next.js, so the unit tests cover it.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';
import { textValues } from '@/lib/forms';

export type Language = components['schemas']['Language'];
export type CatalogTerm = components['schemas']['CatalogTerm'];
export type CatalogProduct = components['schemas']['CatalogProduct'];
export type ProductImage = components['schemas']['ProductImage'];
export type ProductStatus = CatalogProduct['status'];

export const TERM_KINDS = [
  'categories',
  'brands',
  'manufacturers',
  'species',
  'active-ingredients',
  'pack-units',
] as const;
export type TermKind = (typeof TERM_KINDS)[number];

export const isTermKind = (value: unknown): value is TermKind =>
  typeof value === 'string' && (TERM_KINDS as readonly string[]).includes(value);

/** Message keys for the kinds: ICU select keys cannot hold a hyphen. */
export const KIND_KEYS = {
  categories: 'categories',
  brands: 'brands',
  manufacturers: 'manufacturers',
  species: 'species',
  'active-ingredients': 'activeIngredients',
  'pack-units': 'packUnits',
} as const satisfies Record<TermKind, string>;

export type KindKey = (typeof KIND_KEYS)[TermKind];

export interface TermKindRules {
  /** An address per language that public pages use (categories, brands). */
  readonly slug: boolean;
  readonly description: boolean;
  /** A short stable code instead of a slug (species, pack units). */
  readonly code: boolean;
  /** A parent and a position among siblings (categories). */
  readonly parent: boolean;
  /** Deleted ones are kept and can be listed (categories, brands). */
  readonly softDelete: boolean;
}

const PLAIN: TermKindRules = {
  slug: false,
  description: false,
  code: false,
  parent: false,
  softDelete: false,
};

/** Mirrors the API's rules per kind (`modules/catalog/domain/term.ts`); the API is the judge. */
export const TERM_RULES: Record<TermKind, TermKindRules> = {
  categories: { ...PLAIN, slug: true, description: true, parent: true, softDelete: true },
  brands: { ...PLAIN, slug: true, softDelete: true },
  manufacturers: PLAIN,
  species: { ...PLAIN, code: true },
  'active-ingredients': PLAIN,
  'pack-units': { ...PLAIN, code: true },
};

export const catalogPath = (sub = ''): string => adminPath(`/catalog${sub}`);
export const productsPath = (sub = ''): string => catalogPath(`/products${sub}`);
export const termsPath = (kind: TermKind, sub = ''): string => catalogPath(`/terms/${kind}${sub}`);

export const MAX_TERM_NAME_LENGTH = 160;
export const MAX_TERM_DESCRIPTION_LENGTH = 2000;
export const MAX_PRODUCT_NAME_LENGTH = 200;
export const MAX_PRODUCT_DESCRIPTION_LENGTH = 5000;
export const MAX_SLUG_LENGTH = 120;
export const MAX_STRENGTH_LENGTH = 80;
export const MAX_INGREDIENTS = 20;
export const MAX_PRODUCT_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 * 1_048_576;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// Languages

/** The page's language first, then the platform's default, then the rest in display order. */
export function languageOrder(locale: string, languages: readonly Language[]): string[] {
  const codes = languages.map((language) => language.code);
  const defaultCode = languages.find((language) => language.isDefault)?.code;
  const preferred = defaultCode === undefined ? [locale] : [locale, defaultCode];
  return [...new Set([...preferred, ...codes])].filter((code) => codes.includes(code));
}

/** The first text the entity has, in `order`; `language` says which one it is. */
export function pickText<T extends { readonly name: string }>(
  translations: Readonly<Record<string, T>>,
  order: readonly string[],
): { readonly language: string; readonly text: T } | undefined {
  for (const language of order) {
    const text = translations[language];
    if (text !== undefined) return { language, text };
  }
  const [first] = Object.entries(translations);
  return first === undefined ? undefined : { language: first[0], text: first[1] };
}

/** `pickText` reduced to the name, with a fallback for an entity with no text at all. */
export const nameOf = (
  translations: Readonly<Record<string, { readonly name: string }>>,
  order: readonly string[],
  fallback: string,
): string => pickText(translations, order)?.text.name ?? fallback;

// Translations as form fields

export const TRANSLATION_FIELDS = ['name', 'description', 'slug'] as const;
export type TranslationField = (typeof TRANSLATION_FIELDS)[number];
export type TranslationValues = Partial<Record<TranslationField, string>>;
/** By language code. */
export type TranslationsValues = Record<string, TranslationValues>;

/**
 * The form field for one text: the same shape the API's pointers come back in, so
 * `fieldErrors()` lands each error under its own box.
 */
export const translationField = (language: string, field: TranslationField): string =>
  `translations.${language}.${field}`;

const TRANSLATION_NAME_FIELD = /^translations\.([a-z]{2})\.name$/;

/** The languages the form had columns for, from the fields it sent. */
export function languagesFrom(formData: FormData): string[] {
  const languages: string[] = [];
  for (const key of formData.keys()) {
    const match = TRANSLATION_NAME_FIELD.exec(key);
    if (match?.[1] !== undefined && !languages.includes(match[1])) languages.push(match[1]);
  }
  return languages;
}

export function translationsFrom(
  formData: FormData,
  languages: readonly string[],
  fields: readonly TranslationField[] = TRANSLATION_FIELDS,
): TranslationsValues {
  const values: TranslationsValues = {};
  for (const language of languages) {
    const entry: TranslationValues = {};
    for (const field of fields) {
      const value = formData.get(translationField(language, field));
      if (typeof value === 'string') entry[field] = value.trim();
    }
    values[language] = entry;
  }
  return values;
}

/** What the editor shows for an entity the API returned. */
export function translationsOf(
  translations: Readonly<
    Record<
      string,
      { readonly name: string; readonly description: string | null; readonly slug: string | null }
    >
  >,
): TranslationsValues {
  const values: TranslationsValues = {};
  for (const [language, text] of Object.entries(translations)) {
    values[language] = {
      name: text.name,
      description: text.description ?? '',
      slug: text.slug ?? '',
    };
  }
  return values;
}

export interface TranslationBody {
  name: string;
  description?: string | null;
  slug?: string;
}

/**
 * The languages to write: those with any text in them. An empty name still goes (the API answers
 * 422 under it), an empty description clears it where the kind has one, and an empty slug leaves
 * the address to the API, which makes one from the name or keeps the current one. A language with
 * nothing in its column is left out, so what it had stays.
 */
export function translationsBody(
  values: TranslationsValues,
  rules: Pick<TermKindRules, 'description' | 'slug'>,
): Record<string, TranslationBody> {
  const body: Record<string, TranslationBody> = {};
  for (const [language, entry] of Object.entries(values)) {
    const name = entry.name ?? '';
    const description = rules.description ? (entry.description ?? '') : '';
    const slug = rules.slug ? (entry.slug ?? '') : '';
    if (name === '' && description === '' && slug === '') continue;
    const translation: TranslationBody = { name };
    if (rules.description) translation.description = description === '' ? null : description;
    if (rules.slug && slug !== '') translation.slug = slug;
    body[language] = translation;
  }
  return body;
}

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

/** A whole number; anything else is NaN, which reaches the API as JSON null and comes back as 422. */
function wholeNumber(value: string): number {
  return /^\d{1,9}$/.test(value) ? Number(value) : Number.NaN;
}

// Terms

export const TERM_FIELDS = ['code', 'parentId', 'position'] as const;
export type TermField = (typeof TERM_FIELDS)[number];

export interface TermFormValues extends Record<TermField, string> {
  translations: TranslationsValues;
}

export function termValuesFrom(
  formData: FormData,
  languages: readonly string[],
): Partial<TermFormValues> {
  return {
    ...textValues(formData, TERM_FIELDS),
    translations: translationsFrom(formData, languages),
  };
}

/** The form values for a term the API returned. */
export function termValuesOf(term: CatalogTerm): TermFormValues {
  return {
    code: term.code ?? '',
    parentId: term.parentId ?? '',
    position: term.position === null ? '' : String(term.position),
    translations: translationsOf(term.translations),
  };
}

interface TermBodyFields {
  parentId?: string | null;
  position?: number;
  translations: Record<string, TranslationBody>;
}

/** What both the create and the update of a term carry; the code is set once, on creation. */
function termFields(kind: TermKind, values: Partial<TermFormValues>): TermBodyFields {
  const rules = TERM_RULES[kind];
  const body: TermBodyFields = {
    translations: translationsBody(values.translations ?? {}, rules),
  };
  if (rules.parent) {
    const parentId = trimmed(values.parentId);
    body.parentId = parentId === '' ? null : parentId;
    const position = trimmed(values.position);
    if (position !== '') body.position = wholeNumber(position);
  }
  return body;
}

export function createTermBody(kind: TermKind, values: Partial<TermFormValues>) {
  const code = trimmed(values.code).toLowerCase();
  return { ...(TERM_RULES[kind].code && { code }), ...termFields(kind, values) };
}

/** `version` is the one the form was rendered with: the API answers 409 when it moved on. */
export function updateTermBody(kind: TermKind, values: Partial<TermFormValues>, version: number) {
  return { version, ...termFields(kind, values) };
}

export interface CategoryNode {
  readonly term: CatalogTerm;
  readonly children: readonly CatalogTerm[];
}

const bySiblingOrder = (a: CatalogTerm, b: CatalogTerm): number =>
  (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id);

/**
 * Top-level categories with their children, in position order. A child whose parent is not in
 * the list (filtered out, or deleted) stands on its own at the end, so nothing disappears.
 */
export function categoryTree(categories: readonly CatalogTerm[]): CategoryNode[] {
  const ids = new Set(categories.map((category) => category.id));
  const children = new Map<string, CatalogTerm[]>();
  for (const category of categories) {
    if (category.parentId === null || !ids.has(category.parentId)) continue;
    const siblings = children.get(category.parentId) ?? [];
    siblings.push(category);
    children.set(category.parentId, siblings);
  }
  const roots = categories
    .filter((category) => category.parentId === null)
    .sort(bySiblingOrder)
    .map((term) => ({ term, children: (children.get(term.id) ?? []).sort(bySiblingOrder) }));
  const orphans = categories
    .filter((category) => category.parentId !== null && !ids.has(category.parentId))
    .sort(bySiblingOrder)
    .map((term) => ({ term, children: [] }));
  return [...roots, ...orphans];
}

// Products

export const PRODUCT_FIELDS = [
  'categoryId',
  'brandId',
  'manufacturerId',
  'barcode',
  'packQuantity',
  'packUnitCode',
  'dispensingClass',
  'storageClass',
  'taxCategory',
] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];

export const PRODUCT_STATUSES = ['draft', 'published'] as const satisfies readonly ProductStatus[];
export const DISPENSING_CLASSES = ['otc', 'prescription', 'controlled'] as const;
export type DispensingClass = (typeof DISPENSING_CLASSES)[number];
export const STORAGE_CLASSES = ['ambient', 'chilled', 'frozen'] as const;
export type StorageClass = (typeof STORAGE_CLASSES)[number];

const isDispensingClass = (value: string): value is DispensingClass =>
  (DISPENSING_CLASSES as readonly string[]).includes(value);
const isStorageClass = (value: string): value is StorageClass =>
  (STORAGE_CLASSES as readonly string[]).includes(value);
export const isProductStatus = (value: string): value is ProductStatus =>
  (PRODUCT_STATUSES as readonly string[]).includes(value);

export interface IngredientValues {
  ingredientId: string;
  strength: string;
}

export interface ProductFormValues extends Record<ProductField, string> {
  speciesCodes: string[];
  ingredients: IngredientValues[];
  translations: TranslationsValues;
}

/**
 * The ingredient rows, by position: `ingredients.<n>.ingredientId` and `.strength`. A row with no
 * ingredient chosen still goes, so the API's 422 lands under that row rather than the row vanishing.
 */
export function ingredientsFrom(formData: FormData): IngredientValues[] {
  const rows: IngredientValues[] = [];
  for (let at = 0; at < MAX_INGREDIENTS; at += 1) {
    const ingredientId = formData.get(`ingredients.${String(at)}.ingredientId`);
    if (typeof ingredientId !== 'string') break;
    const strength = formData.get(`ingredients.${String(at)}.strength`);
    rows.push({
      ingredientId: ingredientId.trim(),
      strength: typeof strength === 'string' ? strength.trim() : '',
    });
  }
  return rows;
}

export function productValuesFrom(
  formData: FormData,
  languages: readonly string[],
): Partial<ProductFormValues> {
  return {
    ...textValues(formData, PRODUCT_FIELDS),
    speciesCodes: formData
      .getAll('speciesCodes')
      .filter((value): value is string => typeof value === 'string'),
    ingredients: ingredientsFrom(formData),
    translations: translationsFrom(formData, languages),
  };
}

/** The form values for a product the API returned. */
export function productValuesOf(product: CatalogProduct): ProductFormValues {
  return {
    categoryId: product.categoryId,
    brandId: product.brandId ?? '',
    manufacturerId: product.manufacturerId ?? '',
    barcode: product.barcode ?? '',
    packQuantity: product.packQuantity === null ? '' : String(product.packQuantity),
    packUnitCode: product.packUnitCode ?? '',
    dispensingClass: product.dispensingClass,
    storageClass: product.storageClass,
    taxCategory: product.taxCategory,
    speciesCodes: [...product.speciesCodes],
    ingredients: product.ingredients.map((ingredient) => ({
      ingredientId: ingredient.ingredientId,
      strength: ingredient.strength ?? '',
    })),
    translations: translationsOf(product.translations),
  };
}

/**
 * Everything the form shows, every time: the API replaces the species and ingredient lists with
 * what it gets, and an empty optional field clears the value. The category and the classes are
 * what the selects offer; a tampered value falls back to the defaults the API would apply.
 */
export function productBody(values: Partial<ProductFormValues>) {
  const field = (name: ProductField): string => trimmed(values[name]);
  const nullable = (name: ProductField): string | null => (field(name) === '' ? null : field(name));
  const dispensingClass = field('dispensingClass');
  const storageClass = field('storageClass');
  const taxCategory = field('taxCategory');
  return {
    categoryId: field('categoryId'),
    brandId: nullable('brandId'),
    manufacturerId: nullable('manufacturerId'),
    barcode: nullable('barcode'),
    packQuantity: field('packQuantity') === '' ? null : wholeNumber(field('packQuantity')),
    packUnitCode: nullable('packUnitCode'),
    dispensingClass: isDispensingClass(dispensingClass) ? dispensingClass : 'otc',
    storageClass: isStorageClass(storageClass) ? storageClass : 'ambient',
    ...(taxCategory !== '' && { taxCategory }),
    speciesCodes: [...new Set(values.speciesCodes ?? [])],
    ingredients: (values.ingredients ?? []).map(({ ingredientId, strength }) => ({
      ingredientId,
      strength: strength === '' ? null : strength,
    })),
    translations: translationsBody(values.translations ?? {}, { description: true, slug: true }),
  };
}

export type Completeness = 'published' | 'ready' | 'incomplete';

/** Published, ready to go live, or still missing text or a pack size. */
export const completenessOf = (
  product: Pick<CatalogProduct, 'status' | 'publishGaps'>,
): Completeness =>
  product.status === 'published'
    ? 'published'
    : product.publishGaps.length === 0
      ? 'ready'
      : 'incomplete';

export type PublishGap =
  | { readonly kind: 'translation'; readonly language: string; readonly field: TranslationField }
  | { readonly kind: 'field'; readonly field: 'packQuantity' | 'packUnitCode' }
  | { readonly kind: 'other'; readonly pointer: string };

const TRANSLATION_GAP = /^\/translations\/([a-z]{2})\/(name|description|slug)$/;

/** One of the API's `publishGaps` pointers, in terms the page has words for. */
export function describeGap(pointer: string): PublishGap {
  const translation = TRANSLATION_GAP.exec(pointer);
  if (translation?.[1] !== undefined && translation[2] !== undefined) {
    return {
      kind: 'translation',
      language: translation[1],
      field: translation[2] as TranslationField,
    };
  }
  if (pointer === '/packQuantity' || pointer === '/packUnitCode') {
    return { kind: 'field', field: pointer.slice(1) as 'packQuantity' | 'packUnitCode' };
  }
  return { kind: 'other', pointer };
}

/** The image order after moving one image a step towards the front or the back. */
export function movedImageIds(
  images: readonly { id: string }[],
  id: string,
  step: -1 | 1,
): string[] {
  const ids = images.map((image) => image.id);
  const from = ids.indexOf(id);
  const to = from + step;
  if (from === -1 || to < 0 || to >= ids.length) return ids;
  const [moved] = ids.splice(from, 1);
  if (moved !== undefined) ids.splice(to, 0, moved);
  return ids;
}

// List filters

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LANGUAGE_CODE = /^[a-z]{2}$/;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const uuidOf = (query: Query, key: string): string | undefined => {
  const value = first(query, key);
  return UUID.test(value) ? value.toLowerCase() : undefined;
};

export interface ProductFilter {
  readonly status?: ProductStatus;
  readonly categoryId?: string;
  readonly brandId?: string;
  readonly missingLanguage?: string;
  readonly q?: string;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

/**
 * The product list's filters from the page's query string. A value the API would refuse is left
 * out, so the page always renders; the form shows what applied.
 */
export function productFilterFrom(query: Query): ProductFilter {
  const status = first(query, 'status');
  const categoryId = uuidOf(query, 'categoryId');
  const brandId = uuidOf(query, 'brandId');
  const missingLanguage = first(query, 'missingLanguage');
  const q = first(query, 'q').slice(0, 80);
  const cursor = uuidOf(query, 'cursor');
  return {
    ...(isProductStatus(status) && { status }),
    ...(categoryId !== undefined && { categoryId }),
    ...(brandId !== undefined && { brandId }),
    ...(LANGUAGE_CODE.test(missingLanguage) && { missingLanguage }),
    ...(q !== '' && { q }),
    ...(cursor !== undefined && { cursor }),
  };
}

const href = (path: string, entries: Record<string, string | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

/** The product list with `filter` applied; `cursor` asks for the page after it. */
export const productsHref = (filter: ProductFilter, cursor?: string): string =>
  href(productsPath(), { ...filter, cursor });

export interface TermFilter {
  readonly q?: string;
  readonly missingLanguage?: string;
  /** Categories and brands: the deleted ones too. */
  readonly includeDeleted?: 'true';
}

export function termFilterFrom(kind: TermKind, query: Query): TermFilter {
  const q = first(query, 'q').slice(0, 80);
  const missingLanguage = first(query, 'missingLanguage');
  const includeDeleted = TERM_RULES[kind].softDelete && first(query, 'includeDeleted') === 'true';
  return {
    ...(q !== '' && { q }),
    ...(LANGUAGE_CODE.test(missingLanguage) && { missingLanguage }),
    ...(includeDeleted && { includeDeleted: 'true' as const }),
  };
}

export const termsHref = (kind: TermKind, filter: TermFilter): string =>
  href(termsPath(kind), { ...filter });

/** Sorts entities by their name in the page's language, the way people expect a list. */
export function byName<T>(locale: string, nameOfItem: (item: T) => string): (a: T, b: T) => number {
  const collator = new Intl.Collator(locale);
  return (a, b) => collator.compare(nameOfItem(a), nameOfItem(b));
}
