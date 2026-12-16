import { describe, expect, it } from 'vitest';
import { trustProxyHops } from './trust-proxy.js';

describe('trustProxyHops', () => {
  it('is 0 unless TRUST_PROXY_HOPS says otherwise', () => {
    expect(trustProxyHops({})).toBe(0);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: '' })).toBe(0);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: ' 2 ' })).toBe(2);
  });

  it('refuses anything but a whole number', () => {
    for (const value of ['two', '-1', '1.5', '100']) {
      expect(() => trustProxyHops({ TRUST_PROXY_HOPS: value })).toThrow(/whole number/u);
    }
  });
});
