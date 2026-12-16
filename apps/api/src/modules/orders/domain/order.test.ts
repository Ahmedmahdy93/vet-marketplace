import { Money, Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  lineTotalOf,
  type Order,
  type OrderLine,
  orderNumber,
  orderPlacedPayload,
  roundTotal,
  totalsOf,
} from './order.js';

const order: Order = {
  id: '019b1f00-0000-7000-8000-000000000001',
  number: '1042-1',
  checkoutId: '019b1f00-0000-7000-8000-0000000000c0',
  checkoutPosition: 1,
  organizationId: '019b1f00-0000-7000-8000-0000000000a0',
  organizationName: 'عيادة الأمل',
  sellerId: '019b1f00-0000-7000-8000-0000000000b0',
  sellerName: 'Nile Vet Supplies',
  sellerIsPlatform: false,
  status: 'placed',
  paymentMethod: 'cod',
  deliveryFee: Money.of('45'),
  roundingAmount: Money.zero(),
  shipTo: {
    regionCode: 'EG-C',
    city: 'القاهرة',
    addressLine: '12 شارع الهرم',
    contactName: 'د. منى',
    phone: '+201012345678',
  },
  sellerTaxNumber: '123456789',
  sellerLegalName: 'Nile Vet Supplies LLC',
  sellerCommercialRegisterNumber: '54321',
  sellerAddress: { regionCode: 'EG-GZ', city: 'الجيزة', addressLine: '5 شارع المساحة' },
  buyerTaxNumber: '987654321',
  placedBy: '019b1f00-0000-7000-8000-0000000000d0',
  placedAt: new Date('2026-12-15T10:00:00Z'),
  version: 1,
  updatedAt: new Date('2026-12-15T10:00:00Z'),
};

function line(overrides: Partial<OrderLine> = {}): OrderLine {
  return {
    id: '019b1f00-0000-7000-8000-000000000011',
    orderId: order.id,
    position: 1,
    offerId: '019b1f00-0000-7000-8000-000000000021',
    quoteId: null,
    productId: '019b1f00-0000-7000-8000-000000000031',
    categoryId: '019b1f00-0000-7000-8000-000000000041',
    itemCode: '6221234567890',
    packQuantity: 100,
    packUnit: 'ml',
    quantity: 10,
    listUnitPrice: Money.of('120'),
    unitPrice: Money.of('110'),
    tierMinQuantity: 10,
    taxCategory: 'standard',
    vatPercent: Percent.of('14'),
    vatAmount: null,
    commissionPercent: Percent.of('7.5'),
    commissionAmount: Money.of('82.50'),
    commissionSource: { kind: 'agreement', id: '019b1f00-0000-7000-8000-000000000051' },
    unitCost: null,
    leadTimeDays: 2,
    lineTotal: Money.of('1100'),
    names: [
      { languageCode: 'ar', name: 'أموكسيسيلين' },
      { languageCode: 'en', name: 'Amoxicillin' },
    ],
    ...overrides,
  };
}

describe('order maths', () => {
  it('multiplies the price charged by the quantity exactly', () => {
    expect(lineTotalOf(Money.of('110'), 10).toJSON()).toBe('1100.00');
    expect(lineTotalOf(Money.of('0.35'), 3).toJSON()).toBe('1.05');
  });

  it('numbers an order by its checkout and its position in it', () => {
    expect(orderNumber(1042n, 1)).toBe('1042-1');
    expect(orderNumber(1042n, 2)).toBe('1042-2');
  });

  it('rounds the total due once, half away from zero, and keeps the difference', () => {
    expect(roundTotal(Money.of('1145'))).toEqual({
      totalDue: Money.of('1145'),
      roundingAmount: Money.zero(),
    });
    const rounded = roundTotal(Money.of('114.0462'));
    expect(rounded.totalDue.toJSON()).toBe('114.05');
    expect(rounded.roundingAmount.toJSON()).toBe('0.0038');
    const down = roundTotal(Money.of('114.0449'));
    expect(down.totalDue.toJSON()).toBe('114.04');
    expect(down.roundingAmount.toJSON()).toBe('-0.0049');
  });

  it('totals the lines, the fee and the rounding as the view does', () => {
    const totals = totalsOf(
      [
        line(),
        line({
          lineTotal: Money.of('250'),
          commissionAmount: Money.of('0'),
          vatAmount: Money.of('35'),
        }),
      ],
      Money.of('45'),
      Money.zero(),
    );
    expect(totals.linesTotal.toJSON()).toBe('1350.00');
    expect(totals.vatTotal.toJSON()).toBe('35.00');
    expect(totals.commissionTotal.toJSON()).toBe('82.50');
    expect(totals.totalDue.toJSON()).toBe('1395.00');
    expect(totals.lineCount).toBe(2);
  });

  it('keeps the address, the buyer name and the tax numbers out of OrderPlaced', () => {
    const payload = orderPlacedPayload(
      order,
      [line()],
      totalsOf([line()], order.deliveryFee, order.roundingAmount),
    );
    const text = JSON.stringify(payload);
    expect(text).not.toContain('الهرم');
    expect(text).not.toContain('د. منى');
    expect(text).not.toContain('+2010');
    expect(text).not.toContain('123456789');
    expect(text).not.toContain('عيادة الأمل');
    expect(payload).toMatchObject({
      orderId: order.id,
      number: '1042-1',
      sellerName: 'Nile Vet Supplies',
      shipToRegionCode: 'EG-C',
      totalDue: '1145.00',
      commissionTotal: '82.50',
      lines: [
        {
          orderLineId: line().id,
          quantity: 10,
          unitPrice: '110.00',
          lineTotal: '1100.00',
          commissionPercent: '7.50',
          commissionAmount: '82.50',
          commissionSource: { kind: 'agreement', id: '019b1f00-0000-7000-8000-000000000051' },
        },
      ],
    });
  });
});
