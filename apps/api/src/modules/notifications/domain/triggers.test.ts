import { describe, expect, it } from 'vitest';
import { NOTIFIED_EVENTS, triggerOf } from './triggers.js';

const sellerId = '0193a5c0-1111-7aaa-8bbb-000000000001';
const organizationId = '0193a5c0-1111-7aaa-8bbb-000000000002';
const productId = '0193a5c0-1111-7aaa-8bbb-000000000003';

describe('triggerOf', () => {
  it('maps each seller status event to its template, with the store name', () => {
    expect(
      triggerOf({
        type: 'sellers.SellerApproved',
        payload: { sellerId, name: 'Nile', status: 'active' },
      }),
    ).toEqual({ templateKey: 'seller_approved', sellerId, values: { storeName: 'Nile' } });
    expect(
      triggerOf({ type: 'sellers.SellerReinstated', payload: { sellerId, name: 'Nile' } })
        ?.templateKey,
    ).toBe('seller_reinstated');
    expect(
      triggerOf({ type: 'sellers.SellerClosed', payload: { sellerId, name: 'Nile' } })?.templateKey,
    ).toBe('seller_closed');
  });

  it('carries the suspension reason, blank when the event has none', () => {
    expect(
      triggerOf({
        type: 'sellers.SellerSuspended',
        payload: { sellerId, name: 'Nile', reason: 'Settlement overdue' },
      }),
    ).toEqual({
      templateKey: 'seller_suspended',
      sellerId,
      values: { storeName: 'Nile', reason: 'Settlement overdue' },
    });
    expect(
      triggerOf({ type: 'sellers.SellerSuspended', payload: { sellerId, name: 'Nile' } })?.values,
    ).toEqual({ storeName: 'Nile', reason: '' });
  });

  it('maps the organization events to the owners of the organization', () => {
    expect(triggerOf({ type: 'organizations.BuyerVerified', payload: { organizationId } })).toEqual(
      {
        templateKey: 'buyer_verified',
        organizationId,
        values: {},
      },
    );
    expect(
      triggerOf({ type: 'organizations.BuyerVerificationRejected', payload: { organizationId } })
        ?.templateKey,
    ).toBe('buyer_verification_rejected');
  });

  it('maps StockLow with the product to name later', () => {
    expect(
      triggerOf({
        type: 'offers.StockLow',
        payload: { sellerId, productId, offerId: productId, available: 3, threshold: 5 },
      }),
    ).toEqual({
      templateKey: 'stock_low',
      sellerId,
      productId,
      values: { available: 3, threshold: 5 },
    });
  });

  it('ignores an event of another kind or with a payload it cannot read', () => {
    expect(
      triggerOf({ type: 'sellers.SellerUpdated', payload: { sellerId, name: 'Nile' } }),
    ).toBeUndefined();
    expect(triggerOf({ type: 'sellers.SellerApproved', payload: { sellerId } })).toBeUndefined();
    expect(
      triggerOf({ type: 'offers.StockLow', payload: { sellerId, productId, available: -1 } }),
    ).toBeUndefined();
  });

  it('maps every event it subscribes to', () => {
    const payloads: Record<string, Record<string, unknown>> = {
      'sellers.SellerApproved': { sellerId, name: 'Nile' },
      'sellers.SellerSuspended': { sellerId, name: 'Nile', reason: null },
      'sellers.SellerReinstated': { sellerId, name: 'Nile' },
      'sellers.SellerClosed': { sellerId, name: 'Nile' },
      'organizations.BuyerVerified': { organizationId },
      'organizations.BuyerVerificationRejected': { organizationId },
      'offers.StockLow': { sellerId, productId, available: 0, threshold: 5 },
    };
    for (const type of NOTIFIED_EVENTS) {
      expect(triggerOf({ type, payload: payloads[type] ?? {} }), type).toBeDefined();
    }
  });
});
