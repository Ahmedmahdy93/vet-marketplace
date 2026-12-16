import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { normalizeText } from '@vet/i18n';
import {
  type CellError,
  cellsOf,
  checkColumns,
  type CsvTable,
  CsvTableError,
  type ImportMode,
  readTable,
  rowPointer,
} from '../../../shared/csv/cells.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { UPLOAD_KINDS } from '../../../shared/storage/upload-kinds.js';
import {
  OFFER_COLUMNS,
  offerColumnOfError,
  offerColumnOfPointer,
  type OfferRow,
  offerRowChanges,
  parseOfferRow,
} from '../domain/offer-csv.js';
import type { OfferCommand, OfferStatus } from '../domain/offer.js';
import type { OfferState } from './offer-events.js';
import type { ImportFiles, LookupProduct, OffersRepository, ProductLookup } from './ports.js';
import type { SellerOffers } from './seller-offers.js';

/** One import takes at most this many rows; the file is capped by the upload kind. */
export const MAX_IMPORT_ROWS = 5000;

/** How many products a name or barcode lookup reads before deciding it is ambiguous. */
const LOOKUP_LIMIT = 20;

export interface OfferImportResult {
  readonly mode: ImportMode;
  /** Rows in the file, blank ones left out. */
  readonly rows: number;
  readonly created: number;
  readonly updated: number;
  /** Rows that matched an offer and changed nothing. */
  readonly unchanged: number;
}

/** The command that moves an offer to the status a row asks for. */
const COMMAND_TO: Readonly<Record<OfferStatus, OfferCommand>> = {
  active: 'resume',
  paused: 'pause',
  withdrawn: 'withdraw',
};

/** The counts and the errors of one run; thrown inside the transaction to roll it back. */
class Report {
  created = 0;
  updated = 0;
  unchanged = 0;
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

  /** An error a use case answered: its items by column when it has them, else the error itself. */
  failure(row: number, error: DomainError): void {
    if (error.errors.length > 0) {
      for (const item of error.errors) {
        this.errors.push({
          pointer: rowPointer(
            row,
            item.pointer === undefined ? undefined : offerColumnOfPointer(item.pointer),
          ),
          code: item.code,
          ...(item.params === undefined ? {} : { params: item.params }),
        });
      }
      return;
    }
    this.errors.push({
      pointer: rowPointer(row, offerColumnOfError(error.code)),
      code: error.code,
      ...(Object.keys(error.params).length === 0 ? {} : { params: error.params }),
    });
  }

  result(): OfferImportResult {
    return {
      mode: this.mode,
      rows: this.rows,
      created: this.created,
      updated: this.updated,
      unchanged: this.unchanged,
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

/** Text as a name is compared: NFC, Western digits, case folded, one space between words. */
function fold(text: string): string {
  return normalizeText(text).toLowerCase().replace(/\s+/gu, ' ').trim();
}

/**
 * The offers file coming back (architecture doc, "Stock" and the Phase 6 exit check: a seller
 * uploads offers with tiers). The file is one the browser uploaded as an `offer_import`; the API
 * reads it back, checks every row and writes them all through `SellerOffers` in one transaction,
 * so events see each offer as if the seller had saved it. A row with `offer_id` changes that
 * offer; one without names its product and creates the offer, or changes the live offer the
 * seller already has on it. Counts go through the compare-and-set of `stock_seen`. Any row with
 * an error rolls the whole run back and 422 `offers.import_invalid` lists every error by row and
 * column; `validate` does the same run and always rolls back.
 */
export class OfferImport {
  constructor(
    private readonly sellerOffers: SellerOffers,
    private readonly offers: OffersRepository,
    private readonly products: ProductLookup,
    private readonly files: ImportFiles,
    private readonly uow: UnitOfWork,
  ) {}

  async importOffers(
    sellerId: string,
    uploadKey: string,
    mode: ImportMode,
  ): Promise<OfferImportResult> {
    const table = await this.readTable(uploadKey);
    const header = checkColumns(table.columns, OFFER_COLUMNS);
    if (header.duplicate !== undefined) {
      throw new DomainError('offers.import_duplicate_column', { column: header.duplicate });
    }
    if (header.unknown !== undefined) {
      throw new DomainError('offers.import_unknown_column', { column: header.unknown });
    }
    const rows = table.records
      .map((record, index) => parseOfferRow(index + 2, cellsOf(table.columns, record)))
      .filter((row) => !row.blank);
    const report = await this.uow
      .run(async () => {
        const fresh = new Report(mode, rows.length);
        for (const row of rows) await this.row(sellerId, row, fresh);
        if (mode === 'validate' || fresh.errors.length > 0) throw new Rollback(fresh);
        return fresh;
      })
      .catch((error: unknown) => {
        if (error instanceof Rollback) return error.report;
        throw error;
      });
    if (report.errors.length > 0) {
      throw new DomainError(
        'offers.import_invalid',
        { count: report.errors.length },
        report.errors,
      );
    }
    return report.result();
  }

  private async readTable(uploadKey: string): Promise<CsvTable> {
    const bytes = await this.files.read(uploadKey, UPLOAD_KINDS.offer_import.maxBytes);
    if (bytes === undefined) throw new DomainError('offers.import_upload_missing');
    try {
      return readTable(bytes, MAX_IMPORT_ROWS);
    } catch (error) {
      if (!(error instanceof CsvTableError)) throw error;
      switch (error.reason) {
        case 'unreadable':
          throw new DomainError('offers.import_unreadable');
        case 'empty':
          throw new DomainError('offers.import_empty');
        case 'too_large':
          throw new DomainError('offers.import_too_large', { max: MAX_IMPORT_ROWS });
      }
    }
  }

  /** One row in a savepoint: its failure is recorded and the next row still runs. */
  private async row(sellerId: string, row: OfferRow, report: Report): Promise<void> {
    try {
      await this.uow.run(() => this.applyRow(sellerId, row, report), { propagation: 'nested' });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      report.failure(row.number, error as DomainError);
    }
  }

  private async applyRow(sellerId: string, row: OfferRow, report: Report): Promise<void> {
    const errors: CellError[] = [...row.errors];
    let current: OfferState | undefined;
    let productId: string | undefined;
    if (row.offerId !== undefined) {
      const offer = await this.offers.find(row.offerId);
      if (offer?.sellerId !== sellerId) {
        errors.push({ column: 'offer_id', code: 'common.not_found' });
      } else {
        current = (await this.sellerOffers.states([offer]))[0];
      }
    } else {
      productId = await this.resolveProduct(row, errors);
      if (productId !== undefined) {
        const live = await this.offers.findLive(sellerId, productId);
        if (live !== undefined) {
          current = (await this.sellerOffers.states([live]))[0];
        } else if (row.unitPrice === undefined) {
          errors.push({ column: 'unit_price', code: 'validation.required' });
        } else if (row.status === 'withdrawn') {
          errors.push({ column: 'status', code: 'validation.invalid_value' });
        }
      }
    }
    if (
      current !== undefined &&
      row.onHand !== undefined &&
      row.onHand !== current.stock.onHand &&
      row.stockSeen === undefined
    ) {
      errors.push({ column: 'stock_seen', code: 'validation.required' });
    }
    if (errors.length > 0) {
      report.cells(row.number, errors);
      return;
    }
    if (current === undefined) {
      if (productId === undefined || row.unitPrice === undefined) {
        throw new Error('a new offer resolved to no product or price');
      }
      await this.create(sellerId, productId, row, row.unitPrice);
      report.created += 1;
      return;
    }
    if (await this.update(sellerId, current, row)) report.updated += 1;
    else report.unchanged += 1;
  }

  private async create(
    sellerId: string,
    productId: string,
    row: OfferRow,
    unitPrice: string,
  ): Promise<void> {
    const created = await this.sellerOffers.create(sellerId, {
      productId,
      unitPrice,
      priceTiers: row.priceTiers ?? [],
      minOrderQuantity: row.minOrderQuantity ?? 1,
      leadTimeDays: row.leadTimeDays ?? 0,
      expiryFrom: row.expiryFrom ?? null,
      expiryTo: row.expiryTo ?? null,
      note: row.note ?? null,
      onHand: row.onHand ?? 0,
      lowStockThreshold: row.lowStockThreshold ?? 0,
    });
    if (row.status === 'paused') {
      await this.sellerOffers.command(sellerId, created.offer.id, 'pause', created.offer.version);
    }
  }

  /** Applies what the row changes, in the order the API would take it; false when nothing changed. */
  private async update(sellerId: string, current: OfferState, row: OfferRow): Promise<boolean> {
    let state = current;
    let changed = false;
    const changes = offerRowChanges(row, state);
    if (Object.keys(changes).length > 0) {
      state = await this.sellerOffers.update(sellerId, state.offer.id, {
        ...changes,
        version: state.offer.version,
      });
      changed = true;
    }
    if (row.onHand !== undefined && row.onHand !== state.stock.onHand) {
      if (row.stockSeen === undefined) throw new Error('stock_seen checked above');
      state = await this.sellerOffers.setStock(sellerId, state.offer.id, {
        onHand: row.onHand,
        seen: row.stockSeen,
      });
      changed = true;
    }
    if (row.status !== undefined && row.status !== state.offer.status) {
      await this.sellerOffers.command(
        sellerId,
        state.offer.id,
        COMMAND_TO[row.status],
        state.offer.version,
      );
      changed = true;
    }
    return changed;
  }

  /** The published product a row names by id, barcode or exact name; undefined with an error otherwise. */
  private async resolveProduct(row: OfferRow, errors: CellError[]): Promise<string | undefined> {
    if (row.productId !== undefined) {
      const product = await this.products
        .list({ includeDeleted: true, ids: [row.productId], limit: 1 })
        .then((page) => page.products[0]);
      if (product === undefined || !isPublished(product)) {
        errors.push({ column: 'product_id', code: 'offers.product_not_available' });
        return undefined;
      }
      return product.id;
    }
    const column = row.barcode !== undefined ? 'barcode' : 'product_name';
    const value = row.barcode ?? row.productName;
    if (value === undefined) {
      errors.push({ column: 'product_id', code: 'validation.required' });
      return undefined;
    }
    const { products } = await this.products.list({
      includeDeleted: false,
      status: 'published',
      q: value,
      limit: LOOKUP_LIMIT,
    });
    const wanted = fold(value);
    const matches = products.filter((product) =>
      column === 'barcode'
        ? product.barcode === value
        : product.translations.some((translation) => fold(translation.name) === wanted),
    );
    if (matches.length === 1 && matches[0] !== undefined) return matches[0].id;
    errors.push({
      column,
      code: matches.length === 0 ? 'offers.unknown_product' : 'offers.ambiguous_product',
      params: { value },
    });
    return undefined;
  }
}

function isPublished(product: LookupProduct): boolean {
  return product.status === 'published' && product.deletedAt === null;
}
