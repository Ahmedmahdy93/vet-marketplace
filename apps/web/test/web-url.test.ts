import { afterEach, describe, expect, it, vi } from 'vitest';
import { secureCookies, webUrl } from '../src/lib/web-url';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the public origin', () => {
  it('comes from WEB_URL without a trailing slash, or is unknown', () => {
    vi.stubEnv('WEB_URL', 'https://staging.example.com/');
    expect(webUrl()).toBe('https://staging.example.com');
    vi.stubEnv('WEB_URL', '  ');
    expect(webUrl()).toBeUndefined();
    vi.stubEnv('WEB_URL', '');
    expect(webUrl()).toBeUndefined();
  });

  it('decides whether cookies are Secure, else the environment does', () => {
    vi.stubEnv('WEB_URL', 'https://staging.example.com');
    vi.stubEnv('NODE_ENV', 'development');
    expect(secureCookies()).toBe(true);
    vi.stubEnv('WEB_URL', 'http://vet-staging-123.eu-north-1.elb.amazonaws.com');
    vi.stubEnv('NODE_ENV', 'production');
    expect(secureCookies()).toBe(false);
    vi.stubEnv('WEB_URL', '');
    expect(secureCookies()).toBe(true);
    vi.stubEnv('NODE_ENV', 'development');
    expect(secureCookies()).toBe(false);
  });
});
