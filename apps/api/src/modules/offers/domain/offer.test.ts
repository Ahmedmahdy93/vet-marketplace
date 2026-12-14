import { DomainError } from '@vet/contracts';
import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  canSell,
  checkExpiry,
  nextStatus,
  type Offer,
  offerEventPayload,
  priceOf,
  priceTiersOf,
  rankOffers,
  sellableRegions,
  type StockLevel,
} from './offer.js';
import {
  affectsOffers,
  type SellerCopy,
  sellerCopyFromEvent,
  type SellerZone,
} from './seller-copy.js';

const alexandria: SellerZone = { regionCode: 'EG-ALX', mode: 'courier', fee: Money.of('45') };
const cairo: SellerZone = { regionCode: 'EG-C', mode: 'self', fee: Money.of('0') };

const seller: SellerCopy = {
  sellerId: '11111111-1111-7111-8111-111111111111',
  name: 'Nile Vet Supplies',
  status: 'active',
  score: 70,
  isPlatform: false,
  regionCode: 'EG-C',
  minOrderValue: Money.of('500'),
  zones: [alexandria, cairo],
  sequenceNumber: 4,
};

const offer: Offer = {
  id: '22222222-2222-7222-8222-222222222222',
  productId: '33333333-3333-7333-8333-333333333333',
  sellerId: seller.sellerId,
  status: 'active',
  unitPrice: Money.of('120'),
  minOrderQuantity: 2,
  leadTimeDays: 1,
  expiryFrom: '2027-03-01',
  expiryTo: '2027-09-30',
  note: 'Cold chain kept',
  noteLanguage: 'en',
  version: 3,
  eventSequence: 1,
  createdAt: new Date('2026-12-13T10:00:00Z'),
  updatedAt: new Date('2026-12-13T11:00:00Z'),
};

const stock: StockLevel = { onHand: 10, reserved: 4, averageCost: null, lowStockThreshold: 2 };

/** What `run` throws, for `toMatchObject` on its code, params and errors. */
function failure(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error;
  }
  throw new Error('expected a DomainError');
}

describe('offer status', () => {
  it('moves only along the allowed transitions', () => {
    expect(nextStatus('active', 'pause')).toBe('paused');
    expect(nextStatus('paused', 'resume')).toBe('active');
    expect(nextStatus('paused', 'withdraw')).toBe('withdrawn');
    expect(nextStatus('active', 'resume')).toBeUndefined();
    expect(nextStatus('withdrawn', 'resume')).toBeUndefined();
    expect(nextStatus('withdrawn', 'withdraw')).toBeUndefined();
  });
});

describe('prices and tiers', () => {
  it('accepts prices above zero with at most two decimals', () => {
    expect(priceOf('12.5', 'unitPrice').toJSON()).toBe('12.50');
    expect(failure(() => priceOf('0', 'unitPrice'))).toMatchObject({
      code: 'offers.invalid_price',
    });
    expect(failure(() => priceOf('-3', 'unitPrice'))).toMatchObject({
      code: 'offers.invalid_price',
    });
    expect(failure(() => priceOf('12.345', 'unitPrice'))).toMatchObject({
      code: 'offers.invalid_price',
    });
    expect(failure(() => priceOf('abc', 'tierPrice', '/priceTiers/0/unitPrice'))).toMatchObject({
      code: 'offers.invalid_price',
      params: { field: 'tierPrice' },
      errors: [
        {
          pointer: '/priceTiers/0/unitPrice',
          code: 'offers.invalid_price',
          params: { field: 'tierPrice' },
        },
      ],
    });
  });

  it('sorts tiers and insists that each costs less than the price and the smaller tiers', () => {
    const tiers = priceTiersOf(Money.of('100'), [
      { minQuantity: 50, unitPrice: Money.of('80') },
      { minQuantity: 10, unitPrice: Money.of('90') },
    ]);
    expect(tiers.map((tier) => [tier.minQuantity, tier.unitPrice.toJSON()])).toEqual([
      [10, '90.00'],
      [50, '80.00'],
    ]);
    expect(
      failure(() =>
        priceTiersOf(Money.of('100'), [{ minQuantity: 10, unitPrice: Money.of('100') }]),
      ),
    ).toMatchObject({
      code: 'offers.invalid_price_tiers',
      errors: [{ pointer: '/priceTiers/0/unitPrice' }],
    });
    expect(
      failure(() =>
        priceTiersOf(Money.of('100'), [
          { minQuantity: 50, unitPrice: Money.of('95') },
          { minQuantity: 10, unitPrice: Money.of('90') },
        ]),
      ),
    ).toMatchObject({
      params: { minQuantity: 50 },
      errors: [{ pointer: '/priceTiers/0/unitPrice' }],
    });
    expect(
      failure(() =>
        priceTiersOf(Money.of('100'), [
          { minQuantity: 10, unitPrice: Money.of('90') },
          { minQuantity: 10, unitPrice: Money.of('85') },
        ]),
      ),
    ).toMatchObject({
      code: 'offers.duplicate_price_tier',
      errors: [{ pointer: '/priceTiers/1/minQuantity' }],
    });
  });

  it('keeps the expiry dates in order', () => {
    expect(() => {
      checkExpiry('2027-01-01', '2027-06-30');
    }).not.toThrow();
    expect(() => {
      checkExpiry(null, '2027-06-30');
    }).not.toThrow();
    expect(
      failure(() => {
        checkExpiry('2027-07-01', '2027-06-30');
      }),
    ).toMatchObject({
      code: 'offers.invalid_expiry',
    });
  });
});

describe('canSell and the ranking', () => {
  it('passes an offer only when it and the seller are active and the seller delivers there', () => {
    expect(canSell(offer, seller, 'EG-C')).toBe(true);
    expect(canSell(offer, seller, 'EG-GZ')).toBe(false);
    expect(canSell(offer, seller, null)).toBe(true);
    expect(canSell({ status: 'paused' }, seller, 'EG-C')).toBe(false);
    expect(canSell(offer, { ...seller, status: 'suspended' }, 'EG-C')).toBe(false);
    expect(canSell(offer, undefined, 'EG-C')).toBe(false);
    expect(sellableRegions(offer, seller)).toEqual(['EG-ALX', 'EG-C']);
    expect(sellableRegions(offer, { ...seller, status: 'closed' })).toEqual([]);
    expect(sellableRegions({ status: 'withdrawn' }, seller)).toEqual([]);
  });

  it('ranks in stock first, then the lowest price, then the seller score, then the id', () => {
    const entry = (id: string, price: string, inStock: boolean, score: number) => ({
      offer: { id, unitPrice: Money.of(price) },
      inStock,
      seller: { score },
    });
    const ranked = rankOffers([
      entry('d', '100', false, 90),
      entry('c', '110', true, 50),
      entry('b', '100', true, 50),
      entry('a', '100', true, 80),
      entry('e', '100', true, 80),
    ]);
    expect(ranked.map((item) => item.offer.id)).toEqual(['a', 'e', 'b', 'c', 'd']);
  });
});

describe('event payloads', () => {
  it('carries the whole offer, the seller copy and the governorates where it passes', () => {
    const payload = offerEventPayload(
      offer,
      [{ minQuantity: 10, unitPrice: Money.of('110') }],
      stock,
      seller,
    );
    expect(payload).toEqual({
      offerId: offer.id,
      productId: offer.productId,
      sellerId: seller.sellerId,
      status: 'active',
      unitPrice: '120.00',
      priceTiers: [{ minQuantity: 10, unitPrice: '110.00' }],
      minOrderQuantity: 2,
      leadTimeDays: 1,
      expiryFrom: '2027-03-01',
      expiryTo: '2027-09-30',
      available: 6,
      inStock: true,
      seller: {
        name: 'Nile Vet Supplies',
        status: 'active',
        score: 70,
        isPlatform: false,
        regionCode: 'EG-C',
        minOrderValue: '500.00',
      },
      regionCodes: ['EG-ALX', 'EG-C'],
      sellable: true,
    });
    const orphan = offerEventPayload(offer, [], { ...stock, reserved: 10 }, undefined);
    expect(orphan).toMatchObject({
      seller: null,
      regionCodes: [],
      sellable: false,
      available: 0,
      inStock: false,
    });
  });
});

describe('the seller copy', () => {
  const payload = {
    sellerId: seller.sellerId,
    name: 'Nile Vet Supplies',
    status: 'active',
    isPlatform: false,
    score: 70,
    regionCode: 'EG-C',
    minOrderValue: '500.00',
    deliveryZones: [
      { regionCode: 'EG-C', mode: 'self', fee: '0.00' },
      { regionCode: 'EG-ALX', mode: 'courier', fee: '45.00' },
    ],
    legalName: 'never read',
  };

  it('reads a seller event and sorts its zones, and refuses a payload it cannot apply', () => {
    const copy = sellerCopyFromEvent(payload, 4);
    expect(copy).toEqual(seller);
    expect(sellerCopyFromEvent({ ...payload, status: 'banned' }, 4)).toBeUndefined();
    expect(sellerCopyFromEvent({ sellerId: seller.sellerId }, 4)).toBeUndefined();
    expect(sellerCopyFromEvent(payload, 0)).toBeUndefined();
  });

  it('tells which changes of the copy reach the offers', () => {
    expect(affectsOffers(undefined, seller)).toBe(true);
    expect(affectsOffers(seller, { ...seller, sequenceNumber: 5 })).toBe(false);
    expect(affectsOffers(seller, { ...seller, score: 71 })).toBe(true);
    expect(affectsOffers(seller, { ...seller, status: 'suspended' })).toBe(true);
    expect(affectsOffers(seller, { ...seller, zones: seller.zones.slice(1) })).toBe(true);
    expect(
      affectsOffers(seller, { ...seller, zones: [alexandria, { ...cairo, fee: Money.of('10') }] }),
    ).toBe(true);
  });
});
