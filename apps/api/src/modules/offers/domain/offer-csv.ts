import { Money } from '@vet/money';
import {
  cell,
  type CellError,
  choiceCell,
  dateCell,
  idCell,
  integerCell,
  splitList,
  textCell,
} from '../../../shared/csv/cells.js';
import {
  MAX_LEAD_TIME_DAYS,
  MAX_PRICE_TIERS,
  MAX_QUANTITY,
  type Offer,
  OFFER_STATUSES,
  type OfferStatus,
  type PriceTier,
  type StockLevel,
} from './offer.js';

/**
 * A seller's offers file (architecture doc, "Stock": a count typed or uploaded in the exported
 * CSV is compare-and-set): one row per offer, the columns below. The export writes every column
 * and the same count into `on_hand` and `stock_seen`; the seller edits `on_hand` and sends the
 * file back, so a count that moved meanwhile is refused row by row. A row without `offer_id`
 * names its product by `product_id`, `barcode` or `product_name` and creates the offer; a cell
 * left empty keeps what the offer has. `product_name` is written for reading and only used to
 * find the product of a new row.
 */
export const OFFER_COLUMNS = [
  'offer_id',
  'product_id',
  'barcode',
  'product_name',
  'status',
  'unit_price',
  'price_tiers',
  'min_order_quantity',
  'lead_time_days',
  'expiry_from',
  'expiry_to',
  'note',
  'on_hand',
  'stock_seen',
  'low_stock_threshold',
] as const;

export type OfferColumn = (typeof OFFER_COLUMNS)[number];

export const MAX_NOTE_LENGTH = 500;
export const MAX_BARCODE_LENGTH = 32;
export const MAX_PRODUCT_NAME_LENGTH = 200;
const TIER_LIST = /[;|]/u;
const TIER = /^(\d{1,9})\s*:\s*(\S+)$/u;

/** A tier as the file writes it: `10: 110.50`; the price is checked by the use case. */
export interface OfferRowTier {
  readonly minQuantity: number;
  readonly unitPrice: string;
}

/** One row of the offers file, as typed: the product still to be found for a new offer. */
export interface OfferRow {
  /** The row as a spreadsheet numbers it: the header is row 1. */
  readonly number: number;
  /** Every cell empty: skipped. */
  readonly blank: boolean;
  readonly errors: readonly CellError[];
  readonly offerId?: string | undefined;
  readonly productId?: string | undefined;
  readonly barcode?: string | undefined;
  readonly productName?: string | undefined;
  readonly status?: OfferStatus | undefined;
  readonly unitPrice?: string | undefined;
  readonly priceTiers?: readonly OfferRowTier[] | undefined;
  readonly minOrderQuantity?: number | undefined;
  readonly leadTimeDays?: number | undefined;
  readonly expiryFrom?: string | undefined;
  readonly expiryTo?: string | undefined;
  readonly note?: string | undefined;
  readonly onHand?: number | undefined;
  readonly stockSeen?: number | undefined;
  readonly lowStockThreshold?: number | undefined;
}

/** The header line of an offers file. */
export function offerHeader(): string[] {
  return [...OFFER_COLUMNS];
}

function parseTiers(value: string, errors: CellError[]): OfferRowTier[] | undefined {
  const tiers: OfferRowTier[] = [];
  for (const item of splitList(value, TIER_LIST)) {
    const match = TIER.exec(item);
    if (match?.[1] === undefined || match[2] === undefined) {
      errors.push({
        column: 'price_tiers',
        code: 'validation.invalid_format',
        params: { format: 'price_tiers' },
      });
      return undefined;
    }
    tiers.push({ minQuantity: Number.parseInt(match[1], 10), unitPrice: match[2] });
  }
  if (tiers.length > MAX_PRICE_TIERS) {
    errors.push({
      column: 'price_tiers',
      code: 'validation.too_big',
      params: { maximum: MAX_PRICE_TIERS },
    });
    return undefined;
  }
  return tiers;
}

/** Reads one row; every cell that cannot be read adds an error and is left out. */
export function parseOfferRow(number: number, cells: Readonly<Record<string, string>>): OfferRow {
  const errors: CellError[] = [];
  const value = (column: OfferColumn): string => cell(cells, column);
  const blank = OFFER_COLUMNS.every((column) => value(column) === '');
  const optional = <T>(
    column: OfferColumn,
    read: (raw: string) => T | undefined,
  ): T | undefined => {
    const raw = value(column);
    return raw === '' ? undefined : read(raw);
  };
  const count = (column: OfferColumn, min: number): number | undefined =>
    optional(column, (raw) => integerCell(column, raw, min, MAX_QUANTITY, errors));
  return {
    number,
    blank,
    errors,
    offerId: optional('offer_id', (raw) => idCell('offer_id', raw, errors)),
    productId: optional('product_id', (raw) => idCell('product_id', raw, errors)),
    barcode: optional('barcode', (raw) => textCell('barcode', raw, MAX_BARCODE_LENGTH, errors)),
    productName: optional('product_name', (raw) =>
      textCell('product_name', raw, MAX_PRODUCT_NAME_LENGTH, errors),
    ),
    status: optional('status', (raw) => choiceCell('status', raw, OFFER_STATUSES, errors)),
    unitPrice: optional('unit_price', (raw) => raw),
    priceTiers: optional('price_tiers', (raw) => parseTiers(raw, errors)),
    minOrderQuantity: count('min_order_quantity', 1),
    leadTimeDays: optional('lead_time_days', (raw) =>
      integerCell('lead_time_days', raw, 0, MAX_LEAD_TIME_DAYS, errors),
    ),
    expiryFrom: optional('expiry_from', (raw) => dateCell('expiry_from', raw, errors)),
    expiryTo: optional('expiry_to', (raw) => dateCell('expiry_to', raw, errors)),
    note: optional('note', (raw) => textCell('note', raw, MAX_NOTE_LENGTH, errors)),
    onHand: count('on_hand', 0),
    stockSeen: count('stock_seen', 0),
    lowStockThreshold: count('low_stock_threshold', 0),
  };
}

/** An offer as the sheet reads and writes it: the offer, its tiers and its stock. */
export interface OfferSheetEntry {
  readonly offer: Offer;
  readonly tiers: readonly PriceTier[];
  readonly stock: StockLevel;
}

/** What the export says about the product of an offer. */
export interface OfferProductLabel {
  readonly barcode: string | null;
  readonly name: string;
}

/** Tiers as the file writes them: `10: 110.50; 50: 100.00`. */
export function tiersText(tiers: readonly PriceTier[]): string {
  return tiers.map((tier) => `${String(tier.minQuantity)}: ${tier.unitPrice.toJSON()}`).join('; ');
}

/** One row of the export, in `offerHeader` order; the count goes out as both `on_hand` and `stock_seen`. */
export function offerRecord(state: OfferSheetEntry, product: OfferProductLabel): string[] {
  const { offer, stock } = state;
  return [
    offer.id,
    offer.productId,
    product.barcode ?? '',
    product.name,
    offer.status,
    offer.unitPrice.toJSON(),
    tiersText(state.tiers),
    String(offer.minOrderQuantity),
    String(offer.leadTimeDays),
    offer.expiryFrom ?? '',
    offer.expiryTo ?? '',
    offer.note ?? '',
    String(stock.onHand),
    String(stock.onHand),
    String(stock.lowStockThreshold),
  ];
}

/** `Money.of` without throwing: undefined for text that is not an amount. */
function amount(raw: string): Money | undefined {
  try {
    return Money.of(raw);
  } catch {
    return undefined;
  }
}

function sameTiers(a: readonly OfferRowTier[], b: readonly PriceTier[]): boolean {
  if (a.length !== b.length) return false;
  const sorted = [...a].sort((x, y) => x.minQuantity - y.minQuantity);
  return sorted.every((tier, at) => {
    const current = b[at];
    if (current?.minQuantity !== tier.minQuantity) return false;
    return amount(tier.unitPrice)?.eq(current.unitPrice) ?? false;
  });
}

/** The fields of an existing offer a row would change; empty when the row repeats what the offer has. */
export interface OfferRowChanges {
  readonly unitPrice?: string | undefined;
  readonly priceTiers?: readonly OfferRowTier[] | undefined;
  readonly minOrderQuantity?: number | undefined;
  readonly leadTimeDays?: number | undefined;
  readonly expiryFrom?: string | undefined;
  readonly expiryTo?: string | undefined;
  readonly note?: string | undefined;
  readonly lowStockThreshold?: number | undefined;
}

/**
 * What the row changes on the offer it matched: a value equal to the offer's is dropped, so a
 * file exported and sent back untouched changes nothing and publishes no event. A price the
 * file spells differently ("120" for "120.00") counts as the same amount; one that is not an
 * amount is kept for the use case to refuse with its own error.
 */
export function offerRowChanges(row: OfferRow, state: OfferSheetEntry): OfferRowChanges {
  const { offer, stock } = state;
  const changes: { -readonly [K in keyof OfferRowChanges]: OfferRowChanges[K] } = {};
  if (row.unitPrice !== undefined && !(amount(row.unitPrice)?.eq(offer.unitPrice) ?? false)) {
    changes.unitPrice = row.unitPrice;
  }
  if (row.priceTiers !== undefined && !sameTiers(row.priceTiers, state.tiers)) {
    changes.priceTiers = row.priceTiers;
  }
  if (row.minOrderQuantity !== undefined && row.minOrderQuantity !== offer.minOrderQuantity) {
    changes.minOrderQuantity = row.minOrderQuantity;
  }
  if (row.leadTimeDays !== undefined && row.leadTimeDays !== offer.leadTimeDays) {
    changes.leadTimeDays = row.leadTimeDays;
  }
  if (row.expiryFrom !== undefined && row.expiryFrom !== offer.expiryFrom) {
    changes.expiryFrom = row.expiryFrom;
  }
  if (row.expiryTo !== undefined && row.expiryTo !== offer.expiryTo) {
    changes.expiryTo = row.expiryTo;
  }
  if (row.note !== undefined && row.note !== offer.note) changes.note = row.note;
  if (row.lowStockThreshold !== undefined && row.lowStockThreshold !== stock.lowStockThreshold) {
    changes.lowStockThreshold = row.lowStockThreshold;
  }
  return changes;
}

const COLUMN_OF_FIELD: Readonly<Record<string, OfferColumn>> = {
  productId: 'product_id',
  unitPrice: 'unit_price',
  priceTiers: 'price_tiers',
  minOrderQuantity: 'min_order_quantity',
  leadTimeDays: 'lead_time_days',
  expiryFrom: 'expiry_from',
  expiryTo: 'expiry_to',
  note: 'note',
  onHand: 'on_hand',
  seen: 'stock_seen',
  lowStockThreshold: 'low_stock_threshold',
};

/** The column a use case's JSON pointer names, such as `/priceTiers/1/unitPrice`. */
export function offerColumnOfPointer(pointer: string): string | undefined {
  const field = pointer.split('/')[1];
  return field === undefined ? undefined : COLUMN_OF_FIELD[field];
}

/** The column an error without pointers is about, from its code. */
export function offerColumnOfError(code: string): string | undefined {
  switch (code) {
    case 'common.not_found':
    case 'offers.offer_withdrawn':
      return 'offer_id';
    case 'offers.offer_already_exists':
    case 'offers.product_not_available':
      return 'product_id';
    case 'offers.invalid_status_change':
      return 'status';
    case 'offers.stock_changed':
      return 'stock_seen';
    case 'offers.stock_below_reserved':
      return 'on_hand';
    default:
      return undefined;
  }
}
