import { Logger } from '@nestjs/common';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { SigningKeys, SigningKeysUnavailableError } from './signing-keys.js';

type Fetch = typeof fetch;

/** A fetch that answers from a script: each entry is a JWKS to serve, or an error to fail with. */
function scripted(answers: (object | Error)[]): { fetch: Fetch; calls: () => number } {
  let calls = 0;
  const fetchImpl: Fetch = () => {
    const answer = answers[Math.min(calls, answers.length - 1)];
    calls++;
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(Response.json(answer));
  };
  return { fetch: fetchImpl, calls: () => calls };
}

describe('SigningKeys', () => {
  let keySets: { first: object; second: object; token: string; tokenForSecond: string };

  beforeAll(async () => {
    Logger.overrideLogger(false); // the refresh warnings stay out of the test output
    const first = await generateKeyPair('RS256');
    const second = await generateKeyPair('RS256');
    const jwk = async (key: CryptoKey, kid: string) => ({
      ...(await exportJWK(key)),
      kid,
      alg: 'RS256',
    });
    const sign = (key: CryptoKey, kid: string) =>
      new SignJWT({ sub: 'person' }).setProtectedHeader({ alg: 'RS256', kid }).sign(key);
    keySets = {
      first: { keys: [await jwk(first.publicKey, 'k1')] },
      second: { keys: [await jwk(second.publicKey, 'k2')] },
      token: await sign(first.privateKey, 'k1'),
      tokenForSecond: await sign(second.privateKey, 'k2'),
    };
  });

  const header = { alg: 'RS256', kid: 'k1' };
  const compact = (token: string) => {
    const [h = '', p = '', s = ''] = token.split('.');
    return { protected: h, payload: p, signature: s };
  };

  it('fetches the set on first use and keeps it for later tokens', async () => {
    const net = scripted([keySets.first]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch });
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    expect(net.calls()).toBe(1);
  });

  it('retries one failed fetch', async () => {
    const net = scripted([new Error('reset'), keySets.first]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch });
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    expect(net.calls()).toBe(2);
  });

  it('fails with SigningKeysUnavailableError when there is no set and both fetches fail', async () => {
    const net = scripted([new Error('reset')]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch });
    await expect(keys.getKey(header, compact(keySets.token))).rejects.toBeInstanceOf(
      SigningKeysUnavailableError,
    );
    expect(net.calls()).toBe(2);
  });

  it('keeps the last set when a refresh after maxAge fails', async () => {
    const net = scripted([keySets.first, new Error('down')]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch, maxAgeMs: 0 });
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    expect(net.calls()).toBe(3);
  });

  it('refetches once for an unknown key id, outside the cooldown', async () => {
    const net = scripted([keySets.first, keySets.second]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch, cooldownMs: 0 });
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    await expect(
      keys.getKey({ alg: 'RS256', kid: 'k2' }, compact(keySets.tokenForSecond)),
    ).resolves.toBeDefined();
    expect(net.calls()).toBe(2);
  });

  it('does not refetch for an unknown key id during the cooldown', async () => {
    const net = scripted([keySets.first, keySets.second]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch });
    await expect(keys.getKey(header, compact(keySets.token))).resolves.toBeDefined();
    await expect(
      keys.getKey({ alg: 'RS256', kid: 'k2' }, compact(keySets.tokenForSecond)),
    ).rejects.toMatchObject({ code: 'ERR_JWKS_NO_MATCHING_KEY' });
    expect(net.calls()).toBe(1);
  });

  it('rejects an answer that is not a key set', async () => {
    const net = scripted([{ nope: true }]);
    const keys = new SigningKeys('https://keys.test/jwks', { fetch: net.fetch });
    await expect(keys.getKey(header, compact(keySets.token))).rejects.toBeInstanceOf(
      SigningKeysUnavailableError,
    );
  });
});
