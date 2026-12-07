import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from './argon2-password-hasher.js';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('hashes to a PHC string that verifies only the right password', async () => {
    const hash = await hasher.hash('correct horse battery');
    expect(hash).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(await hasher.verify(hash, 'correct horse battery')).toBe(true);
    expect(await hasher.verify(hash, 'correct horse batter')).toBe(false);
    expect(await hasher.hash('correct horse battery')).not.toBe(hash);
  });

  it('refuses a hash it does not understand, and verifyNothing takes a real check', async () => {
    expect(await hasher.verify('$2b$10$abc', 'x')).toBe(false);
    expect(await hasher.verify('', 'x')).toBe(false);
    await expect(hasher.verifyNothing()).resolves.toBeUndefined();
  });
});
