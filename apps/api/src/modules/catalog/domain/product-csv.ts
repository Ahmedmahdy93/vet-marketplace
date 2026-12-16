import type { ErrorParams } from '@vet/contracts';
import {
  type CellError,
  cell,
  checkHeader,
  choiceCell,
  type HeaderCheck,
  idCell,
  integerCell,
  readTranslations,
  type RowTranslation,
  splitList,
  TRANSLATED_FIELDS,
  translatedColumnName,
  translatedColumnOfPointer,
} from './csv.js';
import {
  BARCODE_PATTERN,
  DISPENSING_CLASSES,
  type DispensingClass,
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  MAX_PRODUCT_NAME_LENGTH,
  MAX_STRENGTH_LENGTH,
  type Product,
  PRODUCT_STATUSES,
  type ProductStatus,
  STORAGE_CLASSES,
  type StorageClass,
} from './product.js';
import { isValidSlug, MAX_SLUG_LENGTH } from './slug.js';

/**
 * The products file: one row per product, the fixed columns below, then `name_<lang>`,
 * `description_<lang>` and `slug_<lang>` for every language the file carries. References name
 * a term by id, code, slug or exact name; lists separate items with `;` (ingredients as
 * `name: strength`). `images` lists the product's pictures: the export writes their links, and
 * the import takes upload keys, those links, or addresses on other sites that the worker fetches
 * afterwards (`domain/image-source.ts`); it adds pictures and never removes one. A cell left
 * empty keeps what the product has; the export writes every column, so an exported file imports
 * back unchanged.
 */
export const PRODUCT_COLUMNS = [
  'id',
  'status',
  'barcode',
  'category',
  'brand',
  'manufacturer',
  'pack_quantity',
  'pack_unit',
  'dispensing_class',
  'storage_class',
  'tax_category',
  'species',
  'ingredients',
  'images',
] as const;

export type ProductColumn = (typeof PRODUCT_COLUMNS)[number];

export const MAX_PACK_QUANTITY = 1_000_000;
const TAX_CATEGORY_PATTERN = /^[a-z][a-z_]{0,30}$/u;
const LIST = /[;|]/u;
const LIMITS = {
  name: MAX_PRODUCT_NAME_LENGTH,
  description: MAX_PRODUCT_DESCRIPTION_LENGTH,
  slug: MAX_SLUG_LENGTH,
} as const;

export interface ProductRowIngredient {
  /** An active ingredient by id or name. */
  readonly reference: string;
  readonly strength: string | null;
}

/** One row of the products file, as typed: references still to be resolved against the terms. */
export interface ProductRow {
  /** The row as a spreadsheet numbers it: the header is row 1. */
  readonly number: number;
  /** Every cell empty: skipped. */
  readonly blank: boolean;
  readonly errors: readonly CellError[];
  readonly id?: string | undefined;
  readonly status?: ProductStatus | undefined;
  readonly barcode?: string | undefined;
  readonly category?: string | undefined;
  readonly brand?: string | undefined;
  readonly manufacturer?: string | undefined;
  readonly packQuantity?: number | undefined;
  readonly packUnit?: string | undefined;
  readonly dispensingClass?: DispensingClass | undefined;
  readonly storageClass?: StorageClass | undefined;
  readonly taxCategory?: string | undefined;
  readonly species?: readonly string[] | undefined;
  readonly ingredients?: readonly ProductRowIngredient[] | undefined;
  /** The `images` cell split into entries, still to be read as keys or addresses. */
  readonly images?: readonly string[] | undefined;
  readonly translations: Readonly<Record<string, RowTranslation>>;
}

export function checkProductHeader(
  columns: readonly string[],
  activeLanguages: readonly string[],
): HeaderCheck {
  return checkHeader(columns, PRODUCT_COLUMNS, TRANSLATED_FIELDS, activeLanguages);
}

/** The header line of a products file with these languages. */
export function productHeader(languages: readonly string[]): string[] {
  return [
    ...PRODUCT_COLUMNS,
    ...languages.flatMap((language) =>
      TRANSLATED_FIELDS.map((field) => translatedColumnName(field, language)),
    ),
  ];
}

function parseIngredients(value: string, errors: CellError[]): ProductRowIngredient[] {
  const ingredients: ProductRowIngredient[] = [];
  for (const item of splitList(value, LIST)) {
    const colon = item.indexOf(':');
    const reference = (colon < 0 ? item : item.slice(0, colon)).trim();
    const strength = colon < 0 ? '' : item.slice(colon + 1).trim();
    if (reference === '') {
      errors.push({ column: 'ingredients', code: 'validation.invalid_value' });
      continue;
    }
    if (Array.from(strength).length > MAX_STRENGTH_LENGTH) {
      errors.push({
        column: 'ingredients',
        code: 'validation.too_big',
        params: { maximum: MAX_STRENGTH_LENGTH },
      });
      continue;
    }
    ingredients.push({ reference, strength: strength === '' ? null : strength });
  }
  return ingredients;
}

/** Reads one row; every cell that cannot be read adds an error and is left out. */
export function parseProductRow(
  number: number,
  cells: Readonly<Record<string, string>>,
  languages: readonly string[],
): ProductRow {
  const errors: CellError[] = [];
  const value = (column: ProductColumn): string => cell(cells, column);
  const translations = readTranslations(cells, languages, TRANSLATED_FIELDS, LIMITS, errors);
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
    PRODUCT_COLUMNS.every((column) => value(column) === '') &&
    Object.keys(translations).length === 0 &&
    errors.length === 0;

  const id = value('id');
  const status = value('status');
  const barcode = value('barcode');
  const packQuantity = value('pack_quantity');
  const dispensingClass = value('dispensing_class');
  const storageClass = value('storage_class');
  const taxCategory = value('tax_category');
  const species = value('species');
  const ingredients = value('ingredients');
  const images = value('images');

  if (barcode !== '' && !BARCODE_PATTERN.test(barcode)) {
    errors.push({
      column: 'barcode',
      code: 'validation.invalid_format',
      params: { format: 'barcode' },
    });
  }
  if (taxCategory !== '' && !TAX_CATEGORY_PATTERN.test(taxCategory)) {
    errors.push({ column: 'tax_category', code: 'validation.invalid_value' });
  }

  const row: ProductRow = {
    number,
    blank,
    errors,
    id: id === '' ? undefined : idCell('id', id, errors),
    status: status === '' ? undefined : choiceCell('status', status, PRODUCT_STATUSES, errors),
    barcode: barcode === '' || !BARCODE_PATTERN.test(barcode) ? undefined : barcode,
    category: value('category') || undefined,
    brand: value('brand') || undefined,
    manufacturer: value('manufacturer') || undefined,
    packQuantity:
      packQuantity === ''
        ? undefined
        : integerCell('pack_quantity', packQuantity, 1, MAX_PACK_QUANTITY, errors),
    packUnit: value('pack_unit').toLowerCase() || undefined,
    dispensingClass:
      dispensingClass === ''
        ? undefined
        : choiceCell('dispensing_class', dispensingClass, DISPENSING_CLASSES, errors),
    storageClass:
      storageClass === ''
        ? undefined
        : choiceCell('storage_class', storageClass, STORAGE_CLASSES, errors),
    taxCategory:
      taxCategory === '' || !TAX_CATEGORY_PATTERN.test(taxCategory) ? undefined : taxCategory,
    species: species === '' ? undefined : splitList(species),
    ingredients: ingredients === '' ? undefined : parseIngredients(ingredients, errors),
    images: images === '' ? undefined : splitList(images, LIST),
    translations,
  };
  return row;
}

/** How the export names what a product points at. */
export interface ProductLabels {
  category(id: string): string;
  brand(id: string): string;
  manufacturer(id: string): string;
  packUnit(code: string): string;
  species(code: string): string;
  ingredient(id: string): string;
  /** Where the image can be fetched from. */
  image(storageKey: string): string;
}

/** One row of the export, in `productHeader` order. */
export function productRecord(
  product: Product,
  languages: readonly string[],
  labels: ProductLabels,
): string[] {
  const record: string[] = [
    product.id,
    product.status,
    product.barcode ?? '',
    labels.category(product.categoryId),
    product.brandId === null ? '' : labels.brand(product.brandId),
    product.manufacturerId === null ? '' : labels.manufacturer(product.manufacturerId),
    product.packQuantity === null ? '' : String(product.packQuantity),
    product.packUnitCode === null ? '' : labels.packUnit(product.packUnitCode),
    product.dispensingClass,
    product.storageClass,
    product.taxCategory,
    product.speciesCodes.map((code) => labels.species(code)).join('; '),
    product.ingredients
      .map((item) =>
        item.strength === null
          ? labels.ingredient(item.ingredientId)
          : `${labels.ingredient(item.ingredientId)}: ${item.strength}`,
      )
      .join('; '),
    product.images.map((image) => labels.image(image.storageKey)).join('; '),
  ];
  for (const language of languages) {
    const translation = product.translations.find((row) => row.languageCode === language);
    record.push(translation?.name ?? '', translation?.description ?? '', translation?.slug ?? '');
  }
  return record;
}

const COLUMN_OF_FIELD: Readonly<Record<string, ProductColumn>> = {
  categoryId: 'category',
  brandId: 'brand',
  manufacturerId: 'manufacturer',
  barcode: 'barcode',
  packQuantity: 'pack_quantity',
  packUnitCode: 'pack_unit',
  dispensingClass: 'dispensing_class',
  storageClass: 'storage_class',
  taxCategory: 'tax_category',
  speciesCodes: 'species',
  ingredients: 'ingredients',
  images: 'images',
  status: 'status',
};

/** The column a use case's JSON pointer names, such as `/translations/en/name` or `/speciesCodes/1`. */
export function productColumnOfPointer(pointer: string): string | undefined {
  const translated = translatedColumnOfPointer(pointer);
  if (translated !== undefined) return translated;
  const field = pointer.split('/')[1];
  return field === undefined ? undefined : COLUMN_OF_FIELD[field];
}

/** The column an error without pointers is about, from its code and params. */
export function productColumnOfError(code: string, params: ErrorParams): string | undefined {
  switch (code) {
    case 'common.not_found':
    case 'catalog.product_deleted':
      return 'id';
    case 'catalog.barcode_taken':
      return 'barcode';
    case 'catalog.slug_taken':
      return typeof params.language === 'string'
        ? translatedColumnName('slug', params.language)
        : undefined;
    case 'catalog.already_published':
    case 'catalog.not_published':
      return 'status';
    case 'catalog.image_upload_missing':
    case 'catalog.image_already_attached':
    case 'catalog.too_many_images':
      return 'images';
    case 'catalog.unknown_reference':
    case 'catalog.ambiguous_reference':
      return typeof params.field === 'string' ? COLUMN_OF_FIELD[params.field] : undefined;
    default:
      return undefined;
  }
}
