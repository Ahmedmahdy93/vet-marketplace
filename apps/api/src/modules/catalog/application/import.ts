import { DomainError, type DomainErrorItem, type ErrorParams } from '@vet/contracts';
import { CsvSyntaxError, parseCsv } from '@vet/csv';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { UPLOAD_KINDS } from '../../../shared/storage/upload-kinds.js';
import {
  type CellError,
  type HeaderCheck,
  normalizeColumn,
  type RowTranslation,
  rowPointer,
  translatedColumnName,
} from '../domain/csv.js';
import {
  checkProductHeader,
  parseProductRow,
  productColumnOfError,
  productColumnOfPointer,
  type ProductRow,
} from '../domain/product-csv.js';
import type { Product } from '../domain/product.js';
import {
  checkTermHeader,
  parseTermRow,
  termColumnOfError,
  termColumnOfPointer,
  type TermRow,
} from '../domain/term-csv.js';
import { AMBIGUOUS, TermIndex } from '../domain/term-index.js';
import {
  type Term,
  TERM_KINDS,
  TERM_RULES,
  type TermKind,
  type TranslationInput,
} from '../domain/term.js';
import type {
  ImportFiles,
  LanguageDirectory,
  ProductsRepository,
  TermsRepository,
} from './ports.js';
import type {
  CatalogProducts,
  NewProductInput,
  ProductChanges,
  ProductIngredientInput,
  ProductTranslationInput,
} from './products.js';
import type { CatalogTerms, NewTermInput, TermChanges } from './terms.js';

export const IMPORT_MODES = ['apply', 'validate'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

/** One import takes at most this many rows; the file is capped by the upload kind. */
export const MAX_IMPORT_ROWS = 5000;

export interface ImportResult {
  readonly mode: ImportMode;
  /** Rows in the file, blank ones left out. */
  readonly rows: number;
  readonly created: number;
  readonly updated: number;
  /** Rows that matched an entry and changed nothing. */
  readonly unchanged: number;
  readonly published: number;
  readonly unpublished: number;
}

type ColumnOfPointer = (pointer: string) => string | undefined;
type ColumnOfError = (code: string, params: ErrorParams) => string | undefined;

/** The counts and the errors of one run; thrown inside the transaction to roll it back. */
class Report {
  created = 0;
  updated = 0;
  unchanged = 0;
  published = 0;
  unpublished = 0;
  readonly errors: DomainErrorItem[] = [];

  constructor(
    readonly mode: ImportMode,
    readonly rows: number,
  ) {}

  cells(row: number, errors: readonly CellError[]): void {
    for (const error of errors) {
      this.errors.push({
        pointer: rowPointer(row, error.column),
        code: error.code,
        ...(error.params === undefined ? {} : { params: error.params }),
      });
    }
  }

  /** An error a save answered: its items by column when it has them, else the error itself. */
  failure(
    row: number,
    error: DomainError,
    columnOfPointer: ColumnOfPointer,
    columnOfError: ColumnOfError,
  ): void {
    if (error.errors.length > 0) {
      for (const item of error.errors) {
        this.errors.push({
          pointer: rowPointer(
            row,
            item.pointer === undefined ? undefined : columnOfPointer(item.pointer),
          ),
          code: item.code,
          ...(item.params === undefined ? {} : { params: item.params }),
        });
      }
      return;
    }
    this.errors.push({
      pointer: rowPointer(row, columnOfError(error.code, error.params)),
      code: error.code,
      ...(Object.keys(error.params).length === 0 ? {} : { params: error.params }),
    });
  }

  result(): ImportResult {
    return {
      mode: this.mode,
      rows: this.rows,
      created: this.created,
      updated: this.updated,
      unchanged: this.unchanged,
      published: this.published,
      unpublished: this.unpublished,
    };
  }
}

/** Ends the transaction without committing: a validation run, or a run with errors. */
class Rollback extends Error {
  constructor(readonly report: Report) {
    super('import rolled back');
    this.name = 'Rollback';
  }
}

interface Table {
  readonly columns: readonly string[];
  readonly records: readonly (readonly string[])[];
}

interface ProductTermIndexes {
  readonly category: TermIndex;
  readonly brand: TermIndex;
  readonly manufacturer: TermIndex;
  readonly species: TermIndex;
  readonly active_ingredient: TermIndex;
  readonly pack_unit: TermIndex;
}

interface ProductReferences {
  readonly categoryId?: string | undefined;
  readonly brandId?: string | undefined;
  readonly manufacturerId?: string | undefined;
  readonly packUnitCode?: string | undefined;
  readonly speciesCodes?: readonly string[] | undefined;
  readonly ingredients?: readonly ProductIngredientInput[] | undefined;
}

function headerError(check: HeaderCheck): DomainError | undefined {
  if (check.duplicate !== undefined) {
    return new DomainError('catalog.import_duplicate_column', { column: check.duplicate });
  }
  if (check.unknown !== undefined) {
    return new DomainError('catalog.import_unknown_column', { column: check.unknown });
  }
  if (check.unknownLanguage !== undefined) {
    return new DomainError('catalog.unknown_language', { language: check.unknownLanguage });
  }
  return undefined;
}

/**
 * CSV import for the catalog (architecture doc, "Admin editing": import and export by entity id
 * and language cover the first catalog load). The file is one the browser uploaded as a
 * `catalog_import`; the API reads it back, checks every row, and writes them all through the
 * normal use cases in one transaction, so events and the audit log see each product or term as
 * if staff had saved it. A row matches an entry by id, else by barcode or code, else by a slug or
 * name it gives, and is created when nothing matches; a cell left empty keeps what the entry has.
 * Any row with an error rolls the whole run back and 422 `catalog.import_invalid` lists every
 * error by row and column; `validate` does the same run and always rolls back.
 */
export class CatalogImport {
  constructor(
    private readonly products: CatalogProducts,
    private readonly terms: CatalogTerms,
    private readonly productsRepository: ProductsRepository,
    private readonly termsRepository: TermsRepository,
    private readonly languages: LanguageDirectory,
    private readonly files: ImportFiles,
    private readonly uow: UnitOfWork,
  ) {}

  async importProducts(
    uploadKey: string,
    mode: ImportMode,
    actorUserId: string,
  ): Promise<ImportResult> {
    const table = this.table(await this.readFile(uploadKey));
    const { active } = await this.languages.snapshot();
    const check = checkProductHeader(table.columns, active);
    const invalid = headerError(check);
    if (invalid !== undefined) throw invalid;
    const rows = table.records
      .map((record, index) =>
        parseProductRow(index + 2, cellsOf(table.columns, record), check.languages),
      )
      .filter((row) => !row.blank);
    return this.run(mode, rows.length, async (report) => {
      const indexes = await this.productTermIndexes();
      for (const row of rows) {
        await this.row(
          report,
          row.number,
          () => this.applyProductRow(row, indexes, report, actorUserId),
          productColumnOfPointer,
          productColumnOfError,
        );
      }
    });
  }

  async importTerms(
    kind: TermKind,
    uploadKey: string,
    mode: ImportMode,
    actorUserId: string,
  ): Promise<ImportResult> {
    const table = this.table(await this.readFile(uploadKey));
    const { active } = await this.languages.snapshot();
    const check = checkTermHeader(kind, table.columns, active);
    const invalid = headerError(check);
    if (invalid !== undefined) throw invalid;
    const rows = table.records
      .map((record, index) =>
        parseTermRow(kind, index + 2, cellsOf(table.columns, record), check.languages),
      )
      .filter((row) => !row.blank);
    return this.run(mode, rows.length, async (report) => {
      const index = TermIndex.of(await this.termsRepository.list(kind, { includeDeleted: false }));
      const parents =
        kind === 'category'
          ? index
          : TermIndex.of(await this.termsRepository.list('category', { includeDeleted: false }));
      for (const row of rows) {
        await this.row(
          report,
          row.number,
          () => this.applyTermRow(kind, row, index, parents, report, actorUserId),
          termColumnOfPointer,
          termColumnOfError,
        );
      }
    });
  }

  private async readFile(uploadKey: string): Promise<string> {
    const bytes = await this.files.read(uploadKey, UPLOAD_KINDS.catalog_import.maxBytes);
    if (bytes === undefined) throw new DomainError('catalog.import_upload_missing');
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new DomainError('catalog.import_unreadable');
    }
  }

  private table(text: string): Table {
    let records: string[][];
    try {
      records = parseCsv(text);
    } catch (error) {
      if (error instanceof CsvSyntaxError) throw new DomainError('catalog.import_unreadable');
      throw error;
    }
    const [header, ...rest] = records;
    if (header === undefined) throw new DomainError('catalog.import_empty');
    if (rest.length > MAX_IMPORT_ROWS) {
      throw new DomainError('catalog.import_too_large', { max: MAX_IMPORT_ROWS });
    }
    return { columns: header.map(normalizeColumn), records: rest };
  }

  /** One transaction for the whole file, rolled back after a validation run or on any error. */
  private async run(
    mode: ImportMode,
    rows: number,
    work: (report: Report) => Promise<void>,
  ): Promise<ImportResult> {
    const report = await this.uow
      .run(async () => {
        const fresh = new Report(mode, rows);
        await work(fresh);
        if (mode === 'validate' || fresh.errors.length > 0) throw new Rollback(fresh);
        return fresh;
      })
      .catch((error: unknown) => {
        if (error instanceof Rollback) return error.report;
        throw error;
      });
    if (report.errors.length > 0) {
      throw new DomainError(
        'catalog.import_invalid',
        { count: report.errors.length },
        report.errors,
      );
    }
    return report.result();
  }

  /** One row in a savepoint: its failure is recorded and the next row still runs. */
  private async row(
    report: Report,
    number: number,
    work: () => Promise<void>,
    columnOfPointer: ColumnOfPointer,
    columnOfError: ColumnOfError,
  ): Promise<void> {
    try {
      await this.uow.run(work, { propagation: 'nested' });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      report.failure(number, error as DomainError, columnOfPointer, columnOfError);
    }
  }

  private async productTermIndexes(): Promise<ProductTermIndexes> {
    const lists = await Promise.all(
      TERM_KINDS.map((kind) => this.termsRepository.list(kind, { includeDeleted: false })),
    );
    const indexes = Object.fromEntries(
      TERM_KINDS.map((kind, at) => [kind, TermIndex.of(lists[at] ?? [])]),
    ) as Record<TermKind, TermIndex>;
    return indexes;
  }

  private async applyProductRow(
    row: ProductRow,
    indexes: ProductTermIndexes,
    report: Report,
    actorUserId: string,
  ): Promise<void> {
    const errors: CellError[] = [...row.errors];
    const references = resolveProductReferences(row, indexes, errors);
    const current = await this.matchProduct(row, errors);
    const translations = translationInputs(row.translations, current?.translations, errors);
    if (current === undefined && row.id === undefined) {
      if (row.category === undefined) {
        errors.push({ column: 'category', code: 'validation.required' });
      }
      if (Object.keys(translations).length === 0) {
        errors.push({ column: undefined, code: 'catalog.translation_required' });
      }
    }
    if (errors.length > 0) {
      report.cells(row.number, errors);
      return;
    }
    const fields: ProductChanges = {
      ...references,
      ...(row.barcode === undefined ? {} : { barcode: row.barcode }),
      ...(row.packQuantity === undefined ? {} : { packQuantity: row.packQuantity }),
      ...(row.dispensingClass === undefined ? {} : { dispensingClass: row.dispensingClass }),
      ...(row.storageClass === undefined ? {} : { storageClass: row.storageClass }),
      ...(row.taxCategory === undefined ? {} : { taxCategory: row.taxCategory }),
      ...(Object.keys(translations).length === 0 ? {} : { translations }),
    };
    let product: Product;
    if (current === undefined) {
      if (references.categoryId === undefined) throw new Error('category resolved to nothing');
      const input: NewProductInput = { ...fields, categoryId: references.categoryId, translations };
      product = await this.products.create(input, actorUserId);
      report.created += 1;
    } else {
      product = await this.products.update(current.id, fields, current.version, actorUserId);
      if (product.version === current.version) report.unchanged += 1;
      else report.updated += 1;
    }
    if (row.status === 'published' && product.status !== 'published') {
      await this.products.publishProduct(product.id, product.version, actorUserId);
      report.published += 1;
    } else if (row.status === 'draft' && product.status === 'published') {
      await this.products.unpublishProduct(product.id, product.version, actorUserId);
      report.unpublished += 1;
    }
  }

  /** The product the row is about: by id, else by barcode, else by a slug it gives; undefined for a new one. */
  private async matchProduct(row: ProductRow, errors: CellError[]): Promise<Product | undefined> {
    if (row.id !== undefined) {
      const product = await this.productsRepository.find(row.id);
      if (product === undefined) {
        errors.push({ column: 'id', code: 'common.not_found' });
      } else if (product.deletedAt !== null) {
        errors.push({ column: 'id', code: 'catalog.product_deleted' });
      }
      return product?.deletedAt === null ? product : undefined;
    }
    if (row.barcode !== undefined) {
      const record = await this.productsRepository.findByBarcode(row.barcode);
      if (record !== undefined) return this.productsRepository.find(record.id);
    }
    for (const [language, translation] of Object.entries(row.translations)) {
      if (translation.slug === undefined) continue;
      const found = await this.productsRepository.findBySlug(language, translation.slug);
      if (found?.product.deletedAt === null) return found.product;
    }
    return undefined;
  }

  private async applyTermRow(
    kind: TermKind,
    row: TermRow,
    index: TermIndex,
    parents: TermIndex,
    report: Report,
    actorUserId: string,
  ): Promise<void> {
    const errors: CellError[] = [...row.errors];
    let parentId: string | undefined;
    if (row.parent !== undefined) {
      const parent = parents.resolve(row.parent);
      if (parent === undefined) {
        errors.push({
          column: 'parent',
          code: 'catalog.unknown_reference',
          params: { field: 'parent', value: row.parent },
        });
      } else if (parent === AMBIGUOUS) {
        errors.push({
          column: 'parent',
          code: 'catalog.ambiguous_reference',
          params: { field: 'parent', value: row.parent },
        });
      } else {
        parentId = parent.id;
      }
    }
    const current = await this.matchTerm(kind, row, index, errors);
    const translations = translationInputs(row.translations, current?.translations, errors);
    if (current === undefined && row.id === undefined && Object.keys(translations).length === 0) {
      errors.push({ column: undefined, code: 'catalog.translation_required' });
    }
    if (errors.length > 0) {
      report.cells(row.number, errors);
      return;
    }
    let term: Term;
    if (current === undefined) {
      const input: NewTermInput = {
        ...(row.code === undefined ? {} : { code: row.code }),
        ...(parentId === undefined ? {} : { parentId }),
        ...(row.position === undefined ? {} : { position: row.position }),
        translations,
      };
      term = await this.terms.create(kind, input, actorUserId);
      report.created += 1;
    } else {
      const changes: TermChanges = {
        ...(parentId === undefined ? {} : { parentId }),
        ...(row.position === undefined ? {} : { position: row.position }),
        ...(Object.keys(translations).length === 0 ? {} : { translations }),
      };
      term = await this.terms.update(kind, current.id, changes, current.version, actorUserId);
      if (term.version === current.version) report.unchanged += 1;
      else report.updated += 1;
    }
    index.add(term);
  }

  /** The term the row is about: by id, else by code, else by a slug or a name it gives; undefined for a new one. */
  private async matchTerm(
    kind: TermKind,
    row: TermRow,
    index: TermIndex,
    errors: CellError[],
  ): Promise<Term | undefined> {
    if (row.id !== undefined) {
      const term = await this.termsRepository.find(kind, row.id);
      if (term === undefined) {
        errors.push({ column: 'id', code: 'common.not_found' });
      } else if (term.deletedAt !== null) {
        errors.push({ column: 'id', code: 'catalog.term_deleted' });
      }
      return term?.deletedAt === null ? term : undefined;
    }
    if (row.code !== undefined && TERM_RULES[kind].hasCode) {
      const term = await this.termsRepository.findByCode(kind, row.code);
      if (term !== undefined) return term;
    }
    for (const translation of Object.values(row.translations)) {
      if (translation.slug === undefined) continue;
      const found = index.bySlugInAnyLanguage(translation.slug);
      if (found !== undefined && found !== AMBIGUOUS) return found;
    }
    for (const [language, translation] of Object.entries(row.translations)) {
      if (translation.name === undefined) continue;
      const named = index.named(language, translation.name);
      if (named.length > 1) {
        const column = translatedColumnName('name', language);
        errors.push({
          column,
          code: 'catalog.ambiguous_reference',
          params: { field: column, value: translation.name },
        });
        return undefined;
      }
      if (named[0] !== undefined) return named[0];
    }
    return undefined;
  }
}

function cellsOf(columns: readonly string[], record: readonly string[]): Record<string, string> {
  const cells: Record<string, string> = {};
  columns.forEach((column, index) => {
    cells[column] = record[index] ?? '';
  });
  return cells;
}

/**
 * The translation inputs a row asks for: a language with any cell filled is written; its name
 * comes from the row, else from the entry as it is, and a new language without one is an error.
 */
function translationInputs<T extends ProductTranslationInput & TranslationInput>(
  rowTranslations: Readonly<Record<string, RowTranslation>>,
  existing: readonly { readonly languageCode: string; readonly name: string }[] | undefined,
  errors: CellError[],
): Record<string, T> {
  const inputs: Record<string, T> = {};
  for (const [language, translation] of Object.entries(rowTranslations)) {
    const name = translation.name ?? existing?.find((row) => row.languageCode === language)?.name;
    if (name === undefined) {
      errors.push({ column: translatedColumnName('name', language), code: 'validation.required' });
      continue;
    }
    inputs[language] = {
      name,
      ...(translation.description === undefined ? {} : { description: translation.description }),
      ...(translation.slug === undefined ? {} : { slug: translation.slug }),
    } as T;
  }
  return inputs;
}

function resolveProductReferences(
  row: ProductRow,
  indexes: ProductTermIndexes,
  errors: CellError[],
): ProductReferences {
  const resolve = (column: string, kind: TermKind, value: string): Term | undefined => {
    const term = indexes[kind].resolve(value);
    if (term === undefined) {
      errors.push({
        column,
        code: 'catalog.unknown_reference',
        params: { field: column, value },
      });
      return undefined;
    }
    if (term === AMBIGUOUS) {
      errors.push({
        column,
        code: 'catalog.ambiguous_reference',
        params: { field: column, value },
      });
      return undefined;
    }
    return term;
  };
  const category =
    row.category === undefined ? undefined : resolve('category', 'category', row.category);
  const brand = row.brand === undefined ? undefined : resolve('brand', 'brand', row.brand);
  const manufacturer =
    row.manufacturer === undefined
      ? undefined
      : resolve('manufacturer', 'manufacturer', row.manufacturer);
  const unit =
    row.packUnit === undefined ? undefined : resolve('pack_unit', 'pack_unit', row.packUnit);
  let species: string[] | undefined;
  if (row.species !== undefined) {
    species = [];
    for (const item of row.species) {
      const code = resolve('species', 'species', item)?.code;
      if (code != null) species.push(code);
    }
  }
  let ingredients: ProductIngredientInput[] | undefined;
  if (row.ingredients !== undefined) {
    ingredients = [];
    for (const item of row.ingredients) {
      const term = resolve('ingredients', 'active_ingredient', item.reference);
      if (term !== undefined) ingredients.push({ ingredientId: term.id, strength: item.strength });
    }
  }
  return {
    ...(category === undefined ? {} : { categoryId: category.id }),
    ...(brand === undefined ? {} : { brandId: brand.id }),
    ...(manufacturer === undefined ? {} : { manufacturerId: manufacturer.id }),
    ...(unit?.code == null ? {} : { packUnitCode: unit.code }),
    ...(species === undefined ? {} : { speciesCodes: species }),
    ...(ingredients === undefined ? {} : { ingredients }),
  };
}
