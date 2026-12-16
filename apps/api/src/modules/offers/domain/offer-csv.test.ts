import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  OFFER_COLUMNS,
  offerColumnOfError,
  offerColumnOfPointer,
  offerHeader,
  offerRecord,
  offerRowChanges,
  type OfferSheetEntry,
  parseOfferRow,
} from './offer-csv.js';

const cells = (values: Partial<Record<(typeof OFFER_COLUMNS)[number], string>>) =>
  Object.fromEntries(OFFER_COLUMNS.map((column) => [column, values[column] ?? '']));

const offerId = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8e';
const productId = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8f';

const state: OfferSheetEntry = {
  offer: {
    id: offerId,
    productId,
    sellerId: '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d80',
    status: 'active',
    unitPrice: Money.of('120'),
    minOrderQuantity: 2,
    leadTimeDays: 1,
    expiryFrom: '2027-03-01',
    expiryTo: null,
    note: 'Cold chain kept',
    noteLanguage: 'en',
    version: 3,
    eventSequence: 5,
    createdAt: new Date('2026-12-15T10:00:00Z'),
    updatedAt: new Date('2026-12-15T10:00:00Z'),
  },
  tiers: [
    { minQuantity: 10, unitPrice: Money.of('110.5') },
    { minQuantity: 50, unitPrice: Money.of('100') },
  ],
  stock: { onHand: 12, reserved: 2, averageCost: null, lowStockThreshold: 3 },
};

describe('parseOfferRow', () => {
  it('reads every column, tiers as "min: price" items, and skips a blank row', () => {
    const row = parseOfferRow(2, {
      ...cells({
        offer_id: offerId.toUpperCase(),
        status: 'Paused',
        unit_price: '١٢٠',
        price_tiers: '10: 110.50; 50:100',
        min_order_quantity: '2',
        lead_time_days: '1',
        expiry_from: '2027-03-01',
        note: ' Cold chain kept ',
        on_hand: '12',
        stock_seen: '12',
        low_stock_threshold: '3',
      }),
    });
    expect(row.errors).toEqual([]);
    expect(row).toMatchObject({
      number: 2,
      blank: false,
      offerId,
      status: 'paused',
      unitPrice: '120',
      priceTiers: [
        { minQuantity: 10, unitPrice: '110.50' },
        { minQuantity: 50, unitPrice: '100' },
      ],
      minOrderQuantity: 2,
      leadTimeDays: 1,
      expiryFrom: '2027-03-01',
      note: 'Cold chain kept',
      onHand: 12,
      stockSeen: 12,
      lowStockThreshold: 3,
    });
    expect(row.expiryTo).toBeUndefined();
    expect(parseOfferRow(3, cells({})).blank).toBe(true);
  });

  it('names the cell of every value it cannot read', () => {
    const row = parseOfferRow(4, {
      ...cells({
        offer_id: 'not-an-id',
        status: 'sold',
        price_tiers: '10 110.50',
        min_order_quantity: '0',
        lead_time_days: '400',
        expiry_to: '2027-02-30',
        on_hand: '-1',
      }),
    });
    expect(row.errors.map((error) => [error.column, error.code])).toEqual([
      ['offer_id', 'validation.invalid_format'],
      ['status', 'validation.invalid_value'],
      ['price_tiers', 'validation.invalid_format'],
      ['min_order_quantity', 'validation.too_small'],
      ['lead_time_days', 'validation.too_big'],
      ['expiry_to', 'validation.invalid_format'],
      ['on_hand', 'validation.invalid_format'],
    ]);
    expect(row.blank).toBe(false);
  });
});

describe('offerRecord', () => {
  it('writes the row the import takes, with the count in both stock columns', () => {
    const record = offerRecord(state, { barcode: '6221234567890', name: 'Vitamin E' });
    expect(record).toHaveLength(offerHeader().length);
    expect(record).toEqual([
      offerId,
      productId,
      '6221234567890',
      'Vitamin E',
      'active',
      '120.00',
      '10: 110.50; 50: 100.00',
      '2',
      '1',
      '2027-03-01',
      '',
      'Cold chain kept',
      '12',
      '12',
      '3',
    ]);
    const back = parseOfferRow(
      2,
      Object.fromEntries(offerHeader().map((c, i) => [c, record[i] ?? ''])),
    );
    expect(back.errors).toEqual([]);
    expect(offerRowChanges(back, state)).toEqual({});
  });
});

describe('offerRowChanges', () => {
  it('keeps only what differs from the offer, reading prices as amounts', () => {
    const row = parseOfferRow(
      2,
      cells({
        unit_price: '120.0',
        price_tiers: '50: 100; 10: 110.5',
        min_order_quantity: '3',
        expiry_from: '2027-03-01',
        note: 'Cold chain kept',
        low_stock_threshold: '5',
      }),
    );
    expect(offerRowChanges(row, state)).toEqual({ minOrderQuantity: 3, lowStockThreshold: 5 });
    const retiered = parseOfferRow(2, cells({ price_tiers: '10: 110.5', unit_price: 'abc' }));
    expect(offerRowChanges(retiered, state)).toEqual({
      unitPrice: 'abc',
      priceTiers: [{ minQuantity: 10, unitPrice: '110.5' }],
    });
  });
});

describe('columns of errors', () => {
  it("maps the use cases' pointers and codes back to columns", () => {
    expect(offerColumnOfPointer('/priceTiers/1/unitPrice')).toBe('price_tiers');
    expect(offerColumnOfPointer('/unitPrice')).toBe('unit_price');
    expect(offerColumnOfPointer('/version')).toBeUndefined();
    expect(offerColumnOfError('offers.stock_changed')).toBe('stock_seen');
    expect(offerColumnOfError('offers.stock_below_reserved')).toBe('on_hand');
    expect(offerColumnOfError('offers.invalid_status_change')).toBe('status');
    expect(offerColumnOfError('offers.seller_not_active')).toBeUndefined();
  });
});
