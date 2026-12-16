import {
  DomainError,
  type DomainErrorItem,
  type ErrorParams,
  type ProblemError,
} from '@vet/contracts';
import { errorText, type Language } from '@vet/i18n';
import {
  cellsOf,
  type CsvTable,
  CsvTableError,
  IMPORT_MODES,
  type ImportMode,
  readTable,
} from '../../../shared/csv/cells.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { UPLOAD_KINDS } from '../../../shared/storage/upload-kinds.js';
import {
  type CellError,
  type HeaderCheck,
  type RowTranslation,
  rowPointer,
  translatedColumnName,
} from '../domain/csv.js';
import { WARNING_NAME_SIMILARITY } from '../domain/duplicates.js';
import { type ImageSource, parseImageSource } from '../domain/image-source.js';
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
  DuplicatesRepository,
  ImageFetchesRepository,
  ImageFetchQueue,
  ImportFiles,
  LanguageDirectory,
  ProductsRepository,
  TermsRepository,
} from './ports.js';
import type {
  CatalogProducts,
  KnownImage,
  NewProductInput,
  ProductChanges,
  ProductIngredientInput,
  ProductTranslationInput,
} from './products.js';
import type { CatalogTerms, NewTermInput, TermChanges } from './terms.js';

export { IMPORT_MODES, type ImportMode };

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
  /** Pictures named by address, left for the worker to fetch after the import. */
  readonly imagesQueued: number;
  /** Rows that went through but deserve a look: a new product whose name is close to an existing one. */
  readonly warnings: ProblemError[];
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
  imagesQueued = 0;
  readonly errors: DomainErrorItem[] = [];
  readonly warnings: ProblemError[] = [];
  /** The fetch rows this run inserted, to hand to the worker once the run is committed. */
  readonly fetchIds: string[] = [];

  constructor(
    readonly mode: ImportMode,
    readonly rows: number,
  ) {}

  warn(
    row: number,
    column: string,
    code: 'catalog.possible_duplicate',
    params: ErrorParams,
    language: Language,
  ): void {
    this.warnings.push({
      pointer: rowPointer(row, column),
      code,
      params,
      detail: errorText(language, code, params).detail,
    });
  }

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
      imagesQueued: this.imagesQueued,
      warnings: this.warnings,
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

interface ProductTermIndexes {
  readonly category: TermIndex;
  readonly brand: TermIndex;
  readonly manufacturer: TermIndex;
  readonly species: TermIndex;
  readonly active_ingredient: TermIndex;
  readonly pack_unit: TermIndex;
}

/** The product a row is about, and whether it was reached through a merge. */
interface ProductMatch {
  readonly product: Product;
  readonly viaMerge: boolean;
}

interface ProductImages {
  /** The sources of the row's `images` cell, in order; invalid entries were reported already. */
  readonly sources: readonly ImageSource[];
  /** Upload keys the bucket holds, described before the transaction began. */
  readonly known: ReadonlyMap<string, KnownImage>;
  /** Keys some product already carries: no object check needed, and a clash is reported as such. */
  readonly attached: ReadonlySet<string>;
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
 * error by row and column; `validate` does the same run and always rolls back. A products file
 * also carries `images`: upload keys or the export's links are attached in the run, addresses
 * on other sites are queued for the worker to fetch once the run is committed. A new row whose
 * name is close to a product already there goes through with a warning in the result.
 */
export class CatalogImport {
  constructor(
    private readonly products: CatalogProducts,
    private readonly terms: CatalogTerms,
    private readonly productsRepository: ProductsRepository,
    private readonly termsRepository: TermsRepository,
    private readonly duplicates: DuplicatesRepository,
    private readonly fetches: ImageFetchesRepository,
    private readonly fetchQueue: ImageFetchQueue,
    private readonly languages: LanguageDirectory,
    private readonly files: ImportFiles,
    private readonly uow: UnitOfWork,
  ) {}

  async importProducts(
    uploadKey: string,
    mode: ImportMode,
    actorUserId: string,
    language: Language,
  ): Promise<ImportResult> {
    const table = await this.readTable(uploadKey);
    const { active } = await this.languages.snapshot();
    const check = checkProductHeader(table.columns, active);
    const invalid = headerError(check);
    if (invalid !== undefined) throw invalid;
    const rows = table.records
      .map((record, index) =>
        parseProductRow(index + 2, cellsOf(table.columns, record), check.languages),
      )
      .filter((row) => !row.blank);
    const images = await this.describeImages(rows);
    const report = await this.run(mode, rows.length, async (fresh) => {
      const indexes = await this.productTermIndexes();
      for (const row of rows) {
        await this.row(
          fresh,
          row.number,
          () => this.applyProductRow(row, indexes, images, fresh, actorUserId, language),
          productColumnOfPointer,
          productColumnOfError,
        );
      }
    });
    if (mode === 'apply' && report.fetchIds.length > 0) {
      await this.fetchQueue.enqueue(report.fetchIds);
    }
    return report.result();
  }

  /**
   * Reads every image entry of the file once, before the transaction: which upload keys some
   * product carries already (no object check needed) and what the bucket holds under the rest.
   */
  private async describeImages(rows: readonly ProductRow[]): Promise<Map<number, ProductImages>> {
    const sourcesByRow = new Map<number, ImageSource[]>();
    const keys = new Set<string>();
    for (const row of rows) {
      const sources = (row.images ?? []).map(parseImageSource);
      sourcesByRow.set(row.number, sources);
      for (const source of sources) if (source.kind === 'key') keys.add(source.key);
    }
    const attached = await this.productsRepository.attachedImageKeys([...keys]);
    const known = new Map<string, KnownImage>();
    for (const key of keys) {
      if (attached.has(key)) continue;
      const image = await this.products.describeImage(key);
      if (image !== undefined) known.set(key, image);
    }
    const images = new Map<number, ProductImages>();
    for (const [number, sources] of sourcesByRow) images.set(number, { sources, known, attached });
    return images;
  }

  async importTerms(
    kind: TermKind,
    uploadKey: string,
    mode: ImportMode,
    actorUserId: string,
  ): Promise<ImportResult> {
    const table = await this.readTable(uploadKey);
    const { active } = await this.languages.snapshot();
    const check = checkTermHeader(kind, table.columns, active);
    const invalid = headerError(check);
    if (invalid !== undefined) throw invalid;
    const rows = table.records
      .map((record, index) =>
        parseTermRow(kind, index + 2, cellsOf(table.columns, record), check.languages),
      )
      .filter((row) => !row.blank);
    const report = await this.run(mode, rows.length, async (fresh) => {
      const index = TermIndex.of(await this.termsRepository.list(kind, { includeDeleted: false }));
      const parents =
        kind === 'category'
          ? index
          : TermIndex.of(await this.termsRepository.list('category', { includeDeleted: false }));
      for (const row of rows) {
        await this.row(
          fresh,
          row.number,
          () => this.applyTermRow(kind, row, index, parents, fresh, actorUserId),
          termColumnOfPointer,
          termColumnOfError,
        );
      }
    });
    return report.result();
  }

  private async readTable(uploadKey: string): Promise<CsvTable> {
    const bytes = await this.files.read(uploadKey, UPLOAD_KINDS.catalog_import.maxBytes);
    if (bytes === undefined) throw new DomainError('catalog.import_upload_missing');
    try {
      return readTable(bytes, MAX_IMPORT_ROWS);
    } catch (error) {
      if (!(error instanceof CsvTableError)) throw error;
      switch (error.reason) {
        case 'unreadable':
          throw new DomainError('catalog.import_unreadable');
        case 'empty':
          throw new DomainError('catalog.import_empty');
        case 'too_large':
          throw new DomainError('catalog.import_too_large', { max: MAX_IMPORT_ROWS });
      }
    }
  }

  /** One transaction for the whole file, rolled back after a validation run or on any error. */
  private async run(
    mode: ImportMode,
    rows: number,
    work: (report: Report) => Promise<void>,
  ): Promise<Report> {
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
    return report;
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
    images: ReadonlyMap<number, ProductImages>,
    report: Report,
    actorUserId: string,
    language: Language,
  ): Promise<void> {
    const errors: CellError[] = [...row.errors];
    const references = resolveProductReferences(row, indexes, errors);
    const rowImages = images.get(row.number) ?? {
      sources: [],
      known: new Map(),
      attached: new Set(),
    };
    if (rowImages.sources.some((source) => source.kind === 'invalid')) {
      errors.push({
        column: 'images',
        code: 'validation.invalid_format',
        params: { format: 'url' },
      });
    }
    const match = await this.matchProduct(row, errors);
    const current = match?.product;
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
    if (current === undefined) await this.warnOfLookalikes(row, report, language);
    // A barcode reached through a merge was the old product's: the survivor keeps its own.
    const barcode = match?.viaMerge === true && current?.barcode != null ? undefined : row.barcode;
    const fields: ProductChanges = {
      ...references,
      ...(barcode === undefined ? {} : { barcode }),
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
    }
    product = await this.addImages(product, rowImages, report, actorUserId);
    if (current !== undefined) {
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

  /**
   * The row's pictures: an upload key or an exported link is attached unless the product has it
   * (so an exported file imports back unchanged); an address on another site becomes a fetch row
   * for the worker. Nothing is ever removed by a file.
   */
  private async addImages(
    product: Product,
    images: ProductImages,
    report: Report,
    actorUserId: string,
  ): Promise<Product> {
    let current = product;
    for (const [position, source] of images.sources.entries()) {
      if (source.kind === 'key') {
        if (current.images.some((image) => image.storageKey === source.key)) continue;
        const known = images.known.get(source.key);
        if (known === undefined && !images.attached.has(source.key)) {
          throw new DomainError('catalog.image_upload_missing');
        }
        if (known === undefined) throw new DomainError('catalog.image_already_attached');
        current = await this.products.attachImage(current.id, known, actorUserId);
      } else if (source.kind === 'url') {
        const [inserted] = await this.fetches.insert([
          { productId: current.id, sourceUrl: source.url, position, requestedBy: actorUserId },
        ]);
        if (inserted !== undefined) report.fetchIds.push(inserted.id);
        report.imagesQueued += 1;
      }
    }
    return current;
  }

  /** A new row whose name in some language is close to a live product's: the row goes through with a warning naming that product. */
  private async warnOfLookalikes(
    row: ProductRow,
    report: Report,
    language: Language,
  ): Promise<void> {
    for (const [rowLanguage, translation] of Object.entries(row.translations)) {
      if (translation.name === undefined) continue;
      const [similar] = await this.duplicates.findSimilarNames(
        rowLanguage,
        translation.name,
        WARNING_NAME_SIMILARITY,
        1,
      );
      if (similar === undefined) continue;
      report.warn(
        row.number,
        translatedColumnName('name', rowLanguage),
        'catalog.possible_duplicate',
        {
          name: similar.name,
          productId: similar.productId,
          score: Math.round(similar.similarity * 100) / 100,
        },
        language,
      );
      return;
    }
  }

  /**
   * The product the row is about: by id, else by barcode, else by a slug it gives; undefined for
   * a new one. An id or a barcode of a product merged into another leads to the survivor, as
   * does an old address.
   */
  private async matchProduct(
    row: ProductRow,
    errors: CellError[],
  ): Promise<ProductMatch | undefined> {
    if (row.id !== undefined) {
      const product = await this.productsRepository.find(row.id);
      if (product === undefined) {
        errors.push({ column: 'id', code: 'common.not_found' });
        return undefined;
      }
      if (product.deletedAt === null) return { product, viaMerge: false };
      const survivor =
        product.mergedIntoId === null ? undefined : await this.products.follow({ id: row.id });
      if (survivor === undefined) errors.push({ column: 'id', code: 'catalog.product_deleted' });
      return survivor;
    }
    if (row.barcode !== undefined) {
      const found = await this.products.follow({ barcode: row.barcode });
      if (found !== undefined) return found;
    }
    for (const [language, translation] of Object.entries(row.translations)) {
      if (translation.slug === undefined) continue;
      const found = await this.productsRepository.findBySlug(language, translation.slug);
      if (found?.product.deletedAt === null) return { product: found.product, viaMerge: false };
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
