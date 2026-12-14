import { describe, expect, it } from 'vitest';
import { createApiClient } from '../src/lib/api/client';
import { trustProxyHops, viewerAddress } from '../src/lib/api/viewer-address';

describe('viewerAddress', () => {
  it('reads the address the given number of proxies back', () => {
    // The load balancer alone appended the visitor.
    expect(viewerAddress('203.0.113.9', 1)).toBe('203.0.113.9');
    // CloudFront appended the visitor, then the load balancer appended CloudFront.
    expect(viewerAddress('203.0.113.9, 198.51.100.1', 2)).toBe('203.0.113.9');
    expect(viewerAddress('2001:db8::9,198.51.100.1', 2)).toBe('2001:db8::9');
  });

  it('ignores what the visitor wrote into the header themselves', () => {
    expect(viewerAddress('10.0.0.1, 203.0.113.9', 1)).toBe('203.0.113.9');
    expect(viewerAddress('10.0.0.1, 203.0.113.9, 198.51.100.1', 2)).toBe('203.0.113.9');
  });

  it('answers nothing without proxies, a header, or a well-formed address', () => {
    expect(viewerAddress('203.0.113.9', 0)).toBeUndefined();
    expect(viewerAddress(null, 1)).toBeUndefined();
    expect(viewerAddress('', 1)).toBeUndefined();
    expect(viewerAddress('203.0.113.9', 2)).toBeUndefined();
    expect(viewerAddress('not an address, 198.51.100.1', 2)).toBeUndefined();
  });
});

describe('trustProxyHops', () => {
  it('is 0 unless TRUST_PROXY_HOPS holds a whole number', () => {
    expect(trustProxyHops({})).toBe(0);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: 'two' })).toBe(0);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: '2' })).toBe(2);
  });
});

describe('createApiClient with forwardedFor', () => {
  it('sends the visitor address as X-Forwarded-For', async () => {
    const seen: Headers[] = [];
    const fetchFake: typeof fetch = (input) => {
      seen.push((input as Request).headers);
      return Promise.resolve(
        new Response('{"status":"ok"}', { headers: { 'content-type': 'application/json' } }),
      );
    };
    const api = createApiClient({
      baseUrl: 'http://api.test',
      lang: 'ar',
      fetch: fetchFake,
      forwardedFor: '203.0.113.9',
    });
    await api.GET('/v1/health');
    expect(seen[0]?.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(seen[0]?.get('x-platform')).toBe('web');
  });
});
