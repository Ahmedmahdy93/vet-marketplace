import { DomainError } from '@vet/contracts';
import { describe, expect, it } from 'vitest';
import { AccessTokens } from './access-tokens.js';
import { authConfig } from './config.js';
import type { Principal } from './principal.js';
import { roleAllows } from './principal.js';

const secret = 'test-secret-that-is-long-enough-for-hs256-signing';
const principal: Principal = {
  userId: '0193a3c6-1b5a-7d3e-8f4a-2b1c9d8e7f60',
  sessionId: '0193a3c6-1b5a-7d3e-8f4a-2b1c9d8e7f61',
  roles: ['ops'],
  language: 'en',
};

describe('AccessTokens', () => {
  const tokens = new AccessTokens(authConfig({ AUTH_TOKEN_SECRET: secret }));

  it('issues a token that verifies back to the principal, for 15 minutes', async () => {
    const now = new Date();
    const issued = await tokens.issue(principal, now);
    expect(issued.expiresAt.getTime()).toBe(
      Math.floor(now.getTime() / 1000) * 1000 + 15 * 60 * 1000,
    );
    expect(await tokens.verify(issued.token)).toEqual(principal);
  });

  it('rejects an expired token with identity.token_expired', async () => {
    const issued = await tokens.issue(principal, new Date(Date.now() - 20 * 60 * 1000));
    await expect(tokens.verify(issued.token)).rejects.toMatchObject({
      code: 'identity.token_expired',
    });
  });

  it('rejects a token signed with another secret, or garbage, with common.unauthenticated', async () => {
    const other = new AccessTokens(authConfig({ AUTH_TOKEN_SECRET: `${secret}-other` }));
    const issued = await other.issue(principal);
    const failure = await tokens.verify(issued.token).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(DomainError);
    expect((failure as DomainError).code).toBe('common.unauthenticated');
    await expect(tokens.verify('not.a.token')).rejects.toMatchObject({
      code: 'common.unauthenticated',
    });
  });

  it('needs a secret in production and makes one otherwise', () => {
    expect(() => authConfig({ NODE_ENV: 'production' })).toThrow('AUTH_TOKEN_SECRET');
    expect(() => authConfig({ AUTH_TOKEN_SECRET: 'short' })).toThrow();
    const generated = authConfig({});
    expect(generated.secretGenerated).toBe(true);
    expect(generated.tokenSecret.length).toBeGreaterThanOrEqual(32);
    expect(generated.accessTokenTtlSeconds).toBe(900);
  });
});

describe('roleAllows', () => {
  it('lets admin act as ops, not the other way round', () => {
    expect(roleAllows(['admin'], 'ops')).toBe(true);
    expect(roleAllows(['admin'], 'admin')).toBe(true);
    expect(roleAllows(['ops'], 'ops')).toBe(true);
    expect(roleAllows(['ops'], 'admin')).toBe(false);
    expect(roleAllows([], 'ops')).toBe(false);
  });
});
