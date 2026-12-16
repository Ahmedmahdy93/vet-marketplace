import { describe, expect, it } from 'vitest';
import {
  checkoutCompletedProperties,
  quoteAcceptedProperties,
  userRegisteredProperties,
} from './sink.js';

describe('server event properties', () => {
  it('sends a registration with its first touch, or nulls', () => {
    expect(
      userRegisteredProperties({
        userId: 'u',
        method: 'google',
        platform: 'web',
        language: 'ar',
        firstTouch: { source: 'facebook', medium: 'cpc', campaign: null, referrerDomain: null },
      }),
    ).toEqual({
      method: 'google',
      platform: 'web',
      language: 'ar',
      first_touch_source: 'facebook',
      first_touch_medium: 'cpc',
      first_touch_campaign: null,
      first_touch_referrer_domain: null,
    });
    expect(
      userRegisteredProperties({
        userId: 'u',
        method: 'password',
        platform: 'ios',
        language: 'en',
        firstTouch: null,
      }),
    ).toMatchObject({ first_touch_source: null, first_touch_referrer_domain: null });
  });

  it('sends checkouts and accepted quotes as ids and counts, never amounts', () => {
    const checkout = checkoutCompletedProperties({
      checkoutId: 'c',
      organizationId: 'o',
      lineCount: 3,
      orders: [{ paymentMethod: 'cod' }, { paymentMethod: 'instapay' }],
    });
    expect(checkout).toEqual({
      checkout_id: 'c',
      organization_id: 'o',
      order_count: 2,
      line_count: 3,
      payment_methods: ['cod', 'instapay'],
    });
    const quote = quoteAcceptedProperties({
      quoteId: 'q',
      requestId: 'r',
      organizationId: 'o',
      sellerId: 's',
      orderId: 'x',
      paymentMethod: 'cod',
      lineCount: 2,
    });
    expect(Object.keys(quote).sort()).toEqual([
      'line_count',
      'order_id',
      'organization_id',
      'payment_method',
      'quote_id',
      'quote_request_id',
      'seller_id',
    ]);
    for (const properties of [checkout, quote]) {
      expect(JSON.stringify(properties)).not.toMatch(/total|amount|price/u);
    }
  });
});
