import { describe, expect, it } from 'vitest';
import { canonicalJson, requestHash } from './request-hash.js';

describe('requestHash', () => {
  it('ignores the order of object keys at every depth', () => {
    const a = {
      organizationId: 'o',
      body: { addressId: 'a', payments: [{ sellerId: 's', method: 'cod' }] },
    };
    const b = {
      body: { payments: [{ method: 'cod', sellerId: 's' }], addressId: 'a' },
      organizationId: 'o',
    };
    expect(requestHash(a)).toBe(requestHash(b));
    expect(requestHash(a)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('tells apart different values and the order of array items', () => {
    expect(requestHash({ quantity: 1 })).not.toBe(requestHash({ quantity: 2 }));
    expect(requestHash({ quantity: 1 })).not.toBe(requestHash({ quantity: '1' }));
    expect(requestHash([1, 2])).not.toBe(requestHash([2, 1]));
  });

  it('leaves out undefined properties as JSON does', () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalJson([undefined, 'x'])).toBe('[null,"x"]');
    expect(canonicalJson({ text: 'سلة "x"' })).toBe('{"text":"سلة \\"x\\""}');
  });
});
