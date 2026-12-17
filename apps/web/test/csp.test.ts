import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, newCspNonce, policySources } from '../src/lib/security/csp';

const directives = (policy: string): Map<string, string[]> =>
  new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...values] = directive.split(' ');
      return [name, values];
    }),
  );

describe('the Content-Security-Policy', () => {
  it('runs only scripts with the nonce, or loaded by one, and lets nothing frame the site', () => {
    const policy = directives(
      contentSecurityPolicy('abc123', policySources(true, { NODE_ENV: 'production' })),
    );
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
    expect(policy.get('form-action')).toEqual(["'self'"]);
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
    expect(policy.get('frame-src')).toEqual(["'none'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
    // Over https only: a page served over http on a developer's machine has no https to go to.
    expect(policy.has('upgrade-insecure-requests')).toBe(true);
    expect(
      directives(contentSecurityPolicy('n', policySources(false, {}))).has(
        'upgrade-insecure-requests',
      ),
    ).toBe(false);
  });

  it('adds the bucket, the analytics relay and the sign-in providers the deployment has', () => {
    const sources = policySources(true, {
      NODE_ENV: 'production',
      UPLOADS_ORIGIN: 'https://vet-uploads.s3.eu-north-1.amazonaws.com/',
      POSTHOG_KEY: 'phc_0123456789abcdef',
      POSTHOG_HOST: 'https://e.example.com',
      GOOGLE_CLIENT_ID: '1234.apps.googleusercontent.com',
      APPLE_CLIENT_ID: 'com.example.web',
    });
    const policy = directives(contentSecurityPolicy('n', sources));
    expect(policy.get('connect-src')).toEqual([
      "'self'",
      'https://vet-uploads.s3.eu-north-1.amazonaws.com',
      'https://e.example.com',
      'https://accounts.google.com/gsi/',
      'https://appleid.apple.com',
    ]);
    expect(policy.get('img-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://vet-uploads.s3.eu-north-1.amazonaws.com',
    ]);
    expect(policy.get('frame-src')).toEqual([
      'https://accounts.google.com/gsi/',
      'https://appleid.apple.com',
    ]);
    expect(policy.get('script-src')).toEqual([
      "'self'",
      "'nonce-n'",
      "'strict-dynamic'",
      'https://accounts.google.com/gsi/client',
      'https://appleid.cdn-apple.com',
    ]);
    expect(policy.get('style-src')).toEqual([
      "'self'",
      "'unsafe-inline'",
      'https://accounts.google.com/gsi/style',
    ]);
  });

  it('takes only https origins, or http on this machine, and allows eval only in development', () => {
    expect(policySources(true, { UPLOADS_ORIGIN: 'http://bucket.example.com' }).uploads).toBe(
      undefined,
    );
    expect(policySources(true, { UPLOADS_ORIGIN: 'javascript:alert(1)' }).uploads).toBe(undefined);
    expect(
      policySources(true, { UPLOADS_ORIGIN: "https://x.example.com/'; script-src *" }).uploads,
    ).toBe('https://x.example.com');
    const development = policySources(false, { NODE_ENV: 'development' });
    expect(development.uploads).toBe('http://localhost:4566');
    expect(directives(contentSecurityPolicy('n', development)).get('script-src')).toContain(
      "'unsafe-eval'",
    );
  });

  it('draws a new nonce for every response', () => {
    const nonces = new Set(Array.from({ length: 100 }, () => newCspNonce()));
    expect(nonces.size).toBe(100);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});
