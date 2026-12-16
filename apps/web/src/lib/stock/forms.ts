/**
 * Pure helpers for the own-stock screen: the receipt form's body and the receipt log's filters.
 * Mirrors `modules/offers/api/schemas.ts` for stock receipts; the API is the judge.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';

export type StockReceipt = components['schemas']['StockReceipt'];

export const stockPath = (sub = ''): string => adminPath(`/stock${sub}`);

export const RECEIPT_FIELDS = [
  'offerId',
  'quantity',
  'unitCost',
  'reference',
  'receivedOn',
] as const;
export type ReceiptField = (typeof RECEIPT_FIELDS)[number];

/** The form's values as typed, plus what the API answered after a save. */
export interface ReceiptValues extends Record<ReceiptField, string> {
  /** After a save: the count and the average cost the offer has now. */
  onHandAfter: string;
  averageCostAfter: string;
}

export const MAX_RECEIPT_QUANTITY = 1_000_000;
export const MAX_REFERENCE_LENGTH = 80;

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

/** A whole number from a text field; anything else travels as null and the API answers 422 for the field. */
function wholeNumber(value: string | undefined): number {
  const text = trimmed(value);
  return /^\d{1,9}$/.test(text) ? Number(text) : Number.NaN;
}

/** The POST body; an empty reference or day is left out (the API takes today). */
export function receiptBody(values: Partial<ReceiptValues>) {
  const reference = trimmed(values.reference);
  const receivedOn = trimmed(values.receivedOn);
  return {
    offerId: trimmed(values.offerId).toLowerCase(),
    quantity: wholeNumber(values.quantity),
    unitCost: trimmed(values.unitCost),
    ...(reference !== '' && { reference }),
    ...(receivedOn !== '' && { receivedOn }),
  };
}

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const uuidOf = (query: Query, key: string): string | undefined => {
  const value = first(query, key);
  return UUID.test(value) ? value.toLowerCase() : undefined;
};

const dayOf = (query: Query, key: string): string | undefined => {
  const value = first(query, key);
  return DAY.test(value) ? value : undefined;
};

export interface ReceiptFilter {
  readonly offerId?: string;
  readonly sellerId?: string;
  readonly productId?: string;
  readonly receivedFrom?: string;
  readonly receivedTo?: string;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

/** The log's filters from the page's query string; a value the API would refuse is left out. */
export function receiptFilterFrom(query: Query): ReceiptFilter {
  const offerId = uuidOf(query, 'offerId');
  const sellerId = uuidOf(query, 'sellerId');
  const productId = uuidOf(query, 'productId');
  const receivedFrom = dayOf(query, 'receivedFrom');
  const receivedTo = dayOf(query, 'receivedTo');
  const cursor = first(query, 'cursor');
  return {
    ...(offerId !== undefined && { offerId }),
    ...(sellerId !== undefined && { sellerId }),
    ...(productId !== undefined && { productId }),
    ...(receivedFrom !== undefined && { receivedFrom }),
    ...(receivedTo !== undefined && { receivedTo }),
    ...(cursor !== '' && cursor.length <= 200 && { cursor }),
  };
}

export function receiptsHref(filter: ReceiptFilter, cursor?: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filter, cursor })) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return stockPath(query === '' ? '' : `?${query}`);
}

/** Today as the date input wants it, in the server's clock; staff correct it when the goods came earlier. */
export const todayValue = (now: Date = new Date()): string => now.toISOString().slice(0, 10);
