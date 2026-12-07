import { describe, expect, it } from 'vitest';
import { isErrorCode, problem } from './problem-details.js';

describe('error codes', () => {
  it('accepts <module>.<reason> codes for known modules', () => {
    expect(isErrorCode('common.validation_failed')).toBe(true);
    expect(isErrorCode('checkout.offer_unavailable')).toBe(true);
  });

  it('rejects unknown modules and malformed codes', () => {
    expect(isErrorCode('billing.failed')).toBe(false);
    expect(isErrorCode('checkout')).toBe(false);
    expect(isErrorCode('Checkout.Failed')).toBe(false);
  });

  it('builds an RFC 9457 body', () => {
    expect(problem(404, 'catalog.product_not_found', 'Product not found')).toEqual({
      type: 'about:blank',
      title: 'Product not found',
      status: 404,
      code: 'catalog.product_not_found',
    });
  });
});
