import { describe, expect, it } from 'vitest';
import {
  type ArchivedEvent,
  firstDayOf,
  InvalidEventError,
  isArchived,
  projectionOf,
  quoteOf,
} from './event-facts.js';

const ids = {
  order: '0193a5c0-0000-7000-8000-000000000001',
  checkout: '0193a5c0-0000-7000-8000-000000000002',
  organization: '0193a5c0-0000-7000-8000-000000000003',
  seller: '0193a5c0-0000-7000-8000-000000000004',
  line: '0193a5c0-0000-7000-8000-000000000005',
  offer: '0193a5c0-0000-7000-8000-000000000006',
  product: '0193a5c0-0000-7000-8000-000000000007',
  category: '0193a5c0-0000-7000-8000-000000000008',
  quote: '0193a5c0-0000-7000-8000-000000000009',
  claim: '0193a5c0-0000-7000-8000-00000000000a',
  survivor: '0193a5c0-0000-7000-8000-00000000000b',
};

function event(type: string, payload: unknown, actorUserId: string | null = null): ArchivedEvent {
  return {
    eventId: '0193a5c0-ffff-7000-8000-000000000000',
    type,
    sequenceNumber: 1,
    occurredAt: new Date('2026-12-16T10:00:00Z'),
    payload,
    actorUserId,
  };
}

/** An `orders.OrderPlaced` payload as Orders writes it, with what Analytics does not read too. */
const placed = {
  orderId: ids.order,
  number: '1042-1',
  checkoutId: ids.checkout,
  checkoutPosition: 1,
  organizationId: ids.organization,
  sellerId: ids.seller,
  sellerName: 'صيدلية النيل',
  sellerIsPlatform: false,
  status: 'placed',
  paymentMethod: 'cod',
  shipToRegionCode: 'EG-C',
  placedAt: '2026-12-16T09:59:58.123Z',
  linesTotal: '374.90',
  deliveryFee: '25.00',
  roundingAmount: '0.10',
  totalDue: '400.00',
  commissionTotal: '18.75',
  lines: [
    {
      orderLineId: ids.line,
      position: 1,
      offerId: ids.offer,
      quoteId: null,
      productId: ids.product,
      categoryId: ids.category,
      quantity: 2,
      listUnitPrice: '190.00',
      unitPrice: '187.45',
      tierMinQuantity: 2,
      lineTotal: '374.90',
      taxCategory: 'standard',
      vatPercent: '14',
      commissionPercent: '5',
      commissionAmount: '18.75',
      commissionSource: { kind: 'agreement', id: ids.quote },
      unitCost: null,
    },
  ],
};

describe('projectionOf', () => {
  it('reads an order with its money as exact amounts', () => {
    const projection = projectionOf(event('orders.OrderPlaced', placed));
    if (projection.kind !== 'order_placed') throw new Error(projection.kind);
    const { order } = projection;
    expect(order.placedAt.toISOString()).toBe('2026-12-16T09:59:58.123Z');
    expect(order.totalDue.toJSON()).toBe('400.00');
    expect(order.lines[0]?.lineTotal.toJSON()).toBe('374.90');
    expect(order.lines[0]?.vatPercent?.toJSON()).toBe('14.00');
    expect(quoteOf(order)).toBeNull();
    expect(
      quoteOf({ ...order, lines: order.lines.map((line) => ({ ...line, quoteId: ids.quote })) }),
    ).toBe(ids.quote);
  });

  it('reads a step of the order, the closing with its delivery time', () => {
    expect(
      projectionOf(
        event('orders.OrderClosed', {
          orderId: ids.order,
          status: 'closed',
          actorKind: 'system',
          changedAt: '2026-12-24T10:00:00.000Z',
          deliveredAt: '2026-12-17T08:00:00.000Z',
          lines: [],
        }),
      ),
    ).toEqual({
      kind: 'order_step',
      step: {
        orderId: ids.order,
        status: 'closed',
        actorKind: 'system',
        changedAt: new Date('2026-12-24T10:00:00.000Z'),
        deliveredAt: new Date('2026-12-17T08:00:00.000Z'),
      },
    });
  });

  it('refuses a payload that does not parse, naming the field but never its value', () => {
    const broken = { ...placed, paymentMethod: 'card-4111111111111111', lines: [] };
    expect(() => projectionOf(event('orders.OrderPlaced', broken))).toThrow(InvalidEventError);
    try {
      projectionOf(event('orders.OrderPlaced', broken));
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('paymentMethod');
      expect(message).toContain('lines');
      expect(message).not.toContain('4111');
    }
  });

  it('reads a claim step, its number as text', () => {
    const projection = projectionOf(
      event('claims.ClaimClosed', {
        claimId: ids.claim,
        number: 1001,
        orderId: ids.order,
        orderLineId: ids.line,
        organizationId: ids.organization,
        sellerId: ids.seller,
        sellerIsPlatform: false,
        productId: ids.product,
        kind: 'defective',
        quantity: 1,
        status: 'closed',
        resolution: 'refund',
        refundAmount: '187.45',
        decidedBy: 'seller',
      }),
    );
    if (projection.kind !== 'claim_step') throw new Error(projection.kind);
    expect(projection.step).toBe('closed');
    expect(projection.claim.number).toBe('1001');
    expect(projection.claim.refundAmount?.toJSON()).toBe('187.45');
    expect(projection.claim.closedAt).toBeUndefined();
  });

  it('keeps the names of stores, products and categories, and nothing of other terms', () => {
    expect(
      projectionOf(
        event('sellers.SellerSuspended', {
          sellerId: ids.seller,
          name: 'صيدلية النيل',
          legalName: 'never read',
          status: 'suspended',
          isPlatform: false,
          regionCode: 'EG-C',
        }),
      ),
    ).toEqual({
      kind: 'seller',
      seller: {
        sellerId: ids.seller,
        storeName: 'صيدلية النيل',
        isPlatform: false,
        status: 'suspended',
        regionCode: 'EG-C',
      },
    });
    expect(
      projectionOf(
        event('catalog.ProductMerged', {
          productId: ids.product,
          status: 'published',
          deleted: true,
          categoryId: ids.category,
          brandId: null,
          mergedIntoId: ids.survivor,
          translations: { en: { name: 'Amoxicillin 10%' }, ar: { name: 'أموكسيسيلين ١٠٪' } },
        }),
      ),
    ).toEqual({
      kind: 'product',
      product: {
        productId: ids.product,
        categoryId: ids.category,
        brandId: null,
        status: 'published',
        deleted: true,
        mergedIntoId: ids.survivor,
        names: [
          { languageCode: 'ar', name: 'أموكسيسيلين ١٠٪' },
          { languageCode: 'en', name: 'Amoxicillin 10%' },
        ],
      },
    });
    const term = {
      termId: ids.category,
      parentId: null,
      deleted: false,
      translations: { ar: { name: 'مضادات حيوية' } },
    };
    expect(
      projectionOf(event('catalog.CatalogTermUpdated', { ...term, kind: 'category' })),
    ).toEqual({
      kind: 'category',
      category: {
        categoryId: ids.category,
        parentId: null,
        deleted: false,
        names: [{ languageCode: 'ar', name: 'مضادات حيوية' }],
      },
    });
    expect(projectionOf(event('catalog.CatalogTermUpdated', { ...term, kind: 'brand' }))).toEqual({
      kind: 'none',
    });
    expect(projectionOf(event('offers.OfferChanged', { anything: true }))).toEqual({
      kind: 'none',
    });
  });
});

describe('people, checkouts and quotes', () => {
  const user = '0193a5c0-0000-7000-8000-00000000000c';
  const touch = { source: 'facebook', medium: 'cpc', campaign: null, referrerDomain: null };

  it('reads a registration with its first touch, and older ones without', () => {
    const registered = {
      userId: user,
      method: 'password',
      hasEmail: true,
      hasPhone: false,
      preferredLanguage: 'ar',
      platform: 'web',
    };
    expect(
      projectionOf(event('identity.UserRegistered', { ...registered, firstTouch: touch })),
    ).toEqual({
      kind: 'user_registered',
      user: {
        userId: user,
        method: 'password',
        platform: 'web',
        language: 'ar',
        firstTouch: touch,
      },
    });
    expect(projectionOf(event('identity.UserRegistered', registered))).toMatchObject({
      user: { firstTouch: null },
    });
    expect(projectionOf(event('identity.UserErased', { userId: user }))).toEqual({
      kind: 'user_erased',
      userId: user,
    });
    expect(
      projectionOf(
        event('organizations.OrganizationCreated', {
          organizationId: ids.organization,
          buyerType: 'clinic',
          ownerUserId: user,
        }),
      ),
    ).toEqual({
      kind: 'organization_created',
      organizationId: ids.organization,
      ownerUserId: user,
    });
  });

  it('reads checkouts and accepted quotes with who made them', () => {
    expect(
      projectionOf(
        event(
          'checkout.CheckoutCompleted',
          {
            checkoutId: ids.checkout,
            number: '1042',
            cartId: ids.checkout,
            organizationId: ids.organization,
            lineCount: 3,
            totalDue: '1200.00',
            orders: [{ orderId: ids.order, paymentMethod: 'cod', totalDue: '1200.00' }],
          },
          user,
        ),
      ),
    ).toEqual({
      kind: 'checkout_completed',
      checkout: {
        checkoutId: ids.checkout,
        organizationId: ids.organization,
        lineCount: 3,
        orders: [{ paymentMethod: 'cod' }],
      },
      actorUserId: user,
    });
    expect(
      projectionOf(
        event('quotes.QuoteAccepted', {
          quoteId: ids.quote,
          requestId: ids.claim,
          organizationId: ids.organization,
          sellerId: ids.seller,
          orderId: ids.order,
          paymentMethod: 'instapay',
          lineCount: 2,
          totalDue: '900.00',
        }),
      ),
    ).toMatchObject({ kind: 'quote_accepted', actorUserId: null, quote: { lineCount: 2 } });
  });
});

describe('isArchived and firstDayOf', () => {
  it('leaves searches out of the archive', () => {
    expect(isArchived('search.SearchPerformed')).toBe(false);
    expect(isArchived('orders.OrderPlaced')).toBe(true);
    expect(isArchived('offers.OfferChanged')).toBe(true);
  });

  it('stores a month as its first day', () => {
    expect(firstDayOf('2026-11')).toBe('2026-11-01');
  });
});
