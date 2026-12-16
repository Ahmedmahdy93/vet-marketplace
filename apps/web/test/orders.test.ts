import { describe, expect, it } from 'vitest';
import {
  BADGE_OF_ORDER_STATUS,
  BADGE_OF_PAYMENT_STATUS,
  BADGE_OF_PROOF_STATUS,
  cancelBody,
  CART_ENTRY_PATH,
  cartEntry,
  cartIssues,
  cartPath,
  checkoutBody,
  isIdempotencyKey,
  isOrderStatus,
  isPaymentMethod,
  lineIssues,
  ORDER_STATUSES,
  orderFilterFrom,
  orderPath,
  ordersHref,
  ordersPath,
  PAYMENT_STATUSES,
  placedFrom,
  placedHref,
  priceChanges,
  PROOF_REFERENCE_PATTERN,
  PROOF_STATUSES,
  proofBody,
  quantityFrom,
  reorderedHref,
  reorderNoteFrom,
  sellerIssues,
} from '../src/lib/orders/forms';

const ORGANIZATION = '0193b0a0-1234-7abc-8def-0123456789ab';
const ORDER = '0193b0a0-5678-7abc-9def-0123456789ab';
const SELLER = '0193b0a0-9abc-7abc-8def-0123456789ab';
const OTHER_SELLER = '0193b0a0-def0-7abc-afef-0123456789ab';
const LINE = '0193b0a1-0000-7abc-8def-0123456789ab';

describe('buyer order paths', () => {
  it('live under the organization', () => {
    expect(cartPath(ORGANIZATION)).toBe(`/organizations/${ORGANIZATION}/cart`);
    expect(ordersPath(ORGANIZATION)).toBe(`/organizations/${ORGANIZATION}/orders`);
    expect(orderPath(ORGANIZATION, ORDER)).toBe(`/organizations/${ORGANIZATION}/orders/${ORDER}`);
    expect(CART_ENTRY_PATH).toBe('/cart');
  });

  it('send a person with one organization from the header straight to its cart', () => {
    expect(cartEntry([{ id: ORGANIZATION }])).toBe(cartPath(ORGANIZATION));
    expect(cartEntry([])).toBeUndefined();
    expect(cartEntry([{ id: ORGANIZATION }, { id: ORDER }])).toBeUndefined();
  });

  it('carry the filter and the page in the orders address', () => {
    expect(ordersHref(ORGANIZATION, {})).toBe(ordersPath(ORGANIZATION));
    expect(ordersHref(ORGANIZATION, { status: 'shipped' }, ORDER)).toBe(
      `${ordersPath(ORGANIZATION)}?status=shipped&cursor=${ORDER}`,
    );
  });

  it('read the filter from the query, dropping what the API would refuse', () => {
    expect(orderFilterFrom({ status: 'delivered', cursor: ORDER.toUpperCase() })).toEqual({
      status: 'delivered',
      cursor: ORDER,
    });
    expect(orderFilterFrom({ status: 'lost', cursor: 'abc' })).toEqual({});
    expect(orderFilterFrom({ status: ['placed', 'shipped'] })).toEqual({ status: 'placed' });
  });

  it('say what a checkout placed and what a reorder brought back', () => {
    expect(placedHref(ORGANIZATION, '1042')).toBe(`${ordersPath(ORGANIZATION)}?placed=1042`);
    expect(placedFrom({ placed: '1042' })).toBe('1042');
    expect(placedFrom({ placed: '1042-1' })).toBeUndefined();
    expect(placedFrom({})).toBeUndefined();
    expect(reorderedHref(ORGANIZATION, 3, 1)).toBe(`${cartPath(ORGANIZATION)}?added=3&skipped=1`);
    expect(reorderNoteFrom({ added: '3', skipped: '0' })).toEqual({ added: 3, skipped: 0 });
    expect(reorderNoteFrom({ added: '3' })).toBeUndefined();
    expect(reorderNoteFrom({ added: '-1', skipped: '0' })).toBeUndefined();
  });
});

describe('statuses', () => {
  it('have a badge for every status the API answers', () => {
    expect(Object.keys(BADGE_OF_ORDER_STATUS).sort()).toEqual([...ORDER_STATUSES].sort());
    expect(Object.keys(BADGE_OF_PAYMENT_STATUS).sort()).toEqual([...PAYMENT_STATUSES].sort());
    expect(Object.keys(BADGE_OF_PROOF_STATUS).sort()).toEqual([...PROOF_STATUSES].sort());
  });

  it('recognise only known values', () => {
    expect(isOrderStatus('delivery_failed')).toBe(true);
    expect(isOrderStatus('lost')).toBe(false);
    expect(isPaymentMethod('instapay')).toBe(true);
    expect(isPaymentMethod('card')).toBe(false);
    expect(isPaymentMethod(null)).toBe(false);
  });
});

describe('the cart', () => {
  it('takes a whole number of packs, else 0 for the API to refuse', () => {
    expect(quantityFrom('3')).toBe(3);
    expect(quantityFrom(' 12 ')).toBe(12);
    expect(quantityFrom('0')).toBe(0);
    expect(quantityFrom('1.5')).toBe(0);
    expect(quantityFrom('-2')).toBe(0);
    expect(quantityFrom('')).toBe(0);
    expect(quantityFrom(null)).toBe(0);
  });

  it('places each issue where it applies: a line, a seller or the whole cart', () => {
    const issues = [
      { code: 'checkout.price_changed', detail: 'price', lineId: LINE },
      { code: 'checkout.below_min_order_value', detail: 'minimum', sellerId: SELLER },
      { code: 'checkout.address_required', detail: 'address' },
      { code: 'offers.only_available', detail: 'stock', lineId: LINE, sellerId: SELLER },
    ];
    expect(lineIssues(issues, LINE).map((issue) => issue.detail)).toEqual(['price', 'stock']);
    expect(sellerIssues(issues, SELLER).map((issue) => issue.detail)).toEqual(['minimum']);
    expect(sellerIssues(issues, OTHER_SELLER)).toEqual([]);
    expect(cartIssues(issues).map((issue) => issue.detail)).toEqual(['address']);
  });

  it('confirms the new price of each line still sold whose price moved', () => {
    expect(
      priceChanges([
        { id: 'a', orderable: true, unitPrice: '95.00', confirmedUnitPrice: '100.00' },
        { id: 'b', orderable: true, unitPrice: '50.00', confirmedUnitPrice: '50.00' },
        { id: 'c', orderable: false, unitPrice: '20.00', confirmedUnitPrice: '10.00' },
      ]),
    ).toEqual([{ lineId: 'a', unitPrice: '95.00' }]);
  });
});

describe('the checkout', () => {
  it('sends the address and one valid method per seller', () => {
    const form = new FormData();
    form.set('addressId', ORDER);
    form.set(`method-${SELLER}`, 'instapay');
    form.set(`method-${OTHER_SELLER}`, 'card');
    expect(checkoutBody(form, [SELLER, OTHER_SELLER])).toEqual({
      addressId: ORDER,
      payments: [{ sellerId: SELLER, method: 'instapay' }],
    });
    expect(checkoutBody(new FormData(), [SELLER])).toEqual({ addressId: '', payments: [] });
  });

  it('accepts the idempotency keys the API accepts', () => {
    expect(isIdempotencyKey(ORDER)).toBe(true);
    expect(isIdempotencyKey('short')).toBe(false);
    expect(isIdempotencyKey('has a space in it')).toBe(false);
    expect(isIdempotencyKey('x'.repeat(256))).toBe(false);
    expect(isIdempotencyKey(null)).toBe(false);
  });
});

describe('orders', () => {
  it('cancels with the version read and a reason only when given', () => {
    expect(cancelBody('  ', 3)).toEqual({ version: 3 });
    expect(cancelBody(' Ordered twice ', 3)).toEqual({ version: 3, reason: 'Ordered twice' });
  });

  it('sends a proof with the reference, the receipt or both', () => {
    expect(proofBody({ reference: ' TX123 ', uploadKey: '' })).toEqual({
      reference: 'TX123',
      uploadKey: null,
    });
    expect(proofBody({})).toEqual({ reference: null, uploadKey: null });
  });

  it('checks a reference in the browser as the API does', () => {
    const pattern = new RegExp(`^(?:${PROOF_REFERENCE_PATTERN})$`, 'v');
    expect(pattern.test('IPN-2026 12345')).toBe(true);
    expect(pattern.test('x'.repeat(100))).toBe(true);
    expect(pattern.test('x'.repeat(101))).toBe(false);
    expect(pattern.test(' leading')).toBe(false);
    expect(pattern.test('عربي')).toBe(false);
  });
});
