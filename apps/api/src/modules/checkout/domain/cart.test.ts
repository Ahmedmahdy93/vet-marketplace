import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  buildCart,
  type CartItem,
  type LineFacts,
  paymentIssues,
  reorderQuantity,
  type SellerFacts,
} from './cart.js';

const at = new Date('2026-12-15T10:00:00Z');

function item(id: string, sellerId: string, quantity: number, unitPrice: string): CartItem {
  return {
    id,
    cartId: 'cart',
    offerId: `offer-${id}`,
    productId: `product-${id}`,
    sellerId,
    quantity,
    unitPrice: Money.of(unitPrice),
    createdAt: at,
    updatedAt: at,
  };
}

function facts(id: string, price: string | undefined, extra: Partial<LineFacts> = {}): LineFacts {
  return {
    productId: `product-${id}`,
    currentUnitPrice: price === undefined ? undefined : Money.of(price),
    listUnitPrice: price === undefined ? undefined : Money.of(price),
    tierMinQuantity: null,
    minOrderQuantity: 1,
    available: 100,
    unitCost: null,
    leadTimeDays: price === undefined ? null : 1,
    productOnSale: true,
    problems: [],
    ...extra,
  };
}

function seller(sellerId: string, fee: string | null, minOrderValue = '0'): SellerFacts {
  return {
    sellerId,
    name: `Store ${sellerId}`,
    minOrderValue: Money.of(minOrderValue),
    delivery: fee === null ? null : { mode: 'courier', fee: Money.of(fee) },
  };
}

const context = { hasAddress: true, verificationRequired: false, organizationBlocked: false };

describe('buildCart', () => {
  it('groups lines by seller in the order they were added and adds up the totals', () => {
    const items = [
      item('a', 's1', 2, '100.00'),
      item('b', 's2', 1, '40.50'),
      item('c', 's1', 3, '10.00'),
    ];
    const cart = buildCart(
      items,
      new Map([
        ['a', facts('a', '100.00')],
        ['b', facts('b', '40.50')],
        ['c', facts('c', '10.00')],
      ]),
      new Map([
        ['s1', seller('s1', '25.00')],
        ['s2', seller('s2', '0.00')],
      ]),
      context,
    );
    expect(cart.groups.map((group) => group.seller.sellerId)).toEqual(['s1', 's2']);
    expect(cart.groups[0]?.lines.map((line) => line.item.id)).toEqual(['a', 'c']);
    expect(cart.groups[0]?.subtotal.toJSON()).toBe('230.00');
    expect(cart.groups[0]?.total?.toJSON()).toBe('255.00');
    expect(cart.itemsTotal.toJSON()).toBe('270.50');
    expect(cart.deliveryTotal?.toJSON()).toBe('25.00');
    expect(cart.total?.toJSON()).toBe('295.50');
    expect(cart.lineCount).toBe(3);
    expect(cart.issues).toEqual([]);
  });

  it('lists a changed price, Offers problems and a seller below its minimum by line and seller', () => {
    const cart = buildCart(
      [item('a', 's1', 2, '100.00'), item('b', 's1', 5, '10.00')],
      new Map([
        ['a', facts('a', '90.00')],
        [
          'b',
          facts('b', '10.00', {
            problems: [{ code: 'offers.only_available', params: { available: 3 } }],
          }),
        ],
      ]),
      new Map([['s1', seller('s1', '20.00', '500.00')]]),
      context,
    );
    expect(cart.issues).toEqual([
      {
        code: 'checkout.price_changed',
        params: { previous: '100.00', current: '90.00' },
        records: { lineId: 'a' },
      },
      { code: 'offers.only_available', params: { available: 3 }, records: { lineId: 'b' } },
      {
        code: 'checkout.below_min_order_value',
        params: { minimum: '500.00', subtotal: '230.00' },
        records: { sellerId: 's1' },
      },
    ]);
    // Totals are at today's prices.
    expect(cart.groups[0]?.lines[0]?.lineTotal.toJSON()).toBe('180.00');
  });

  it('leaves lines no longer sold out of the totals with one issue each', () => {
    const cart = buildCart(
      [item('a', 's1', 2, '100.00'), item('b', 's1', 1, '10.00'), item('c', 's1', 1, '5.00')],
      new Map([
        ['a', facts('a', '120.00', { problems: [{ code: 'offers.offer_unavailable' }] })],
        ['b', facts('b', '10.00', { productOnSale: false })],
        ['c', facts('c', '5.00')],
      ]),
      new Map([['s1', seller('s1', '15.00')]]),
      context,
    );
    expect(cart.issues).toEqual([
      { code: 'offers.offer_unavailable', records: { lineId: 'a' } },
      { code: 'checkout.product_unavailable', records: { lineId: 'b' } },
    ]);
    expect(cart.groups[0]?.lines.map((line) => line.orderable)).toEqual([false, false, true]);
    expect(cart.itemsTotal.toJSON()).toBe('5.00');
    expect(cart.total?.toJSON()).toBe('20.00');
  });

  it('treats a line with no facts as an offer no longer sold', () => {
    const cart = buildCart([item('a', 's1', 1, '7.00')], new Map(), new Map(), context);
    expect(cart.issues).toEqual([{ code: 'offers.offer_unavailable', records: { lineId: 'a' } }]);
    expect(cart.groups[0]?.seller.name).toBeNull();
    expect(cart.groups[0]?.lines[0]?.unitPrice.toJSON()).toBe('7.00');
    expect(cart.itemsTotal.isZero()).toBe(true);
  });

  it('has no delivery total while the address or a delivery is unknown, and says why', () => {
    const cart = buildCart(
      [item('a', 's1', 1, '7.00')],
      new Map([['a', facts('a', '7.00')]]),
      new Map([['s1', seller('s1', null)]]),
      { hasAddress: false, verificationRequired: true, organizationBlocked: false },
    );
    expect(cart.deliveryTotal).toBeUndefined();
    expect(cart.total).toBeUndefined();
    expect(cart.groups[0]?.total).toBeUndefined();
    expect(cart.issues).toEqual([
      { code: 'checkout.address_required' },
      { code: 'checkout.buyer_not_verified' },
    ]);
  });

  it('says first when staff blocked the organization', () => {
    const cart = buildCart(
      [item('a', 's1', 1, '7.00')],
      new Map([['a', facts('a', '7.00')]]),
      new Map([['s1', seller('s1', '0.00')]]),
      { hasAddress: true, verificationRequired: false, organizationBlocked: true },
    );
    expect(cart.issues).toEqual([{ code: 'organizations.organization_blocked' }]);
  });
});

describe('paymentIssues', () => {
  const methods = new Map<string, readonly ('cod' | 'instapay')[]>([
    ['s1', ['cod', 'instapay']],
    ['s2', ['cod']],
  ]);

  it('asks for one method per seller in the cart', () => {
    expect(
      paymentIssues(
        ['s1', 's2'],
        [
          { sellerId: 's1', method: 'cod' },
          { sellerId: 's3', method: 'instapay' },
          { sellerId: 's1', method: 'instapay' },
        ],
        methods,
      ),
    ).toEqual([
      { pointer: '/payments/1/sellerId', code: 'checkout.seller_not_in_cart' },
      { pointer: '/payments/2/sellerId', code: 'validation.invalid' },
      {
        pointer: '/payments',
        code: 'checkout.payment_method_missing',
        records: { sellerId: 's2' },
      },
    ]);
    expect(paymentIssues(['s1'], [{ sellerId: 's1', method: 'cod' }], methods)).toEqual([]);
  });

  it('refuses a method the seller does not take', () => {
    expect(
      paymentIssues(
        ['s1', 's2'],
        [
          { sellerId: 's1', method: 'instapay' },
          { sellerId: 's2', method: 'instapay' },
        ],
        methods,
      ),
    ).toEqual([
      {
        pointer: '/payments/1/method',
        code: 'checkout.payment_method_unavailable',
        params: { method: 'instapay' },
        records: { sellerId: 's2' },
      },
    ]);
  });
});

describe('reorderQuantity', () => {
  it('raises a past quantity to the offer minimum and caps it', () => {
    expect(reorderQuantity(3, 1)).toBe(3);
    expect(reorderQuantity(3, 10)).toBe(10);
    expect(reorderQuantity(2_000_000, 1)).toBe(1_000_000);
  });
});
