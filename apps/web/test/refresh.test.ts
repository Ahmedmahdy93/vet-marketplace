import { describe, expect, it } from 'vitest';
import { createSessionRefresher } from '../src/lib/auth/refresh';

const SESSION = {
  accessToken: 'new-access',
  accessTokenExpiresAt: '2026-12-08T10:15:00.000Z',
  refreshToken: 'new-refresh',
  refreshTokenExpiresAt: '2027-01-07T10:00:00.000Z',
  user: { id: 'u', email: null, phone: null, name: null, preferredLanguage: 'ar', roles: [] },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function fakeApi(answer: (body: { refreshToken: string }) => Response | Error) {
  const calls: { url: string; body: { refreshToken: string } }[] = [];
  const fetchFake: typeof fetch = async (input) => {
    const request = input as Request;
    const body = (await request.json()) as { refreshToken: string };
    calls.push({ url: request.url, body });
    const result = answer(body);
    if (result instanceof Error) throw result;
    return result;
  };
  return { calls, fetch: fetchFake };
}

describe('createSessionRefresher', () => {
  it('posts the refresh token once for simultaneous callers and hands all of them the new pair', async () => {
    const api = fakeApi(() => json(200, SESSION));
    const refresh = createSessionRefresher({ baseUrl: 'http://api.test', fetch: api.fetch });

    const [first, second, third] = await Promise.all([
      refresh('token-1'),
      refresh('token-1'),
      refresh('token-1'),
    ]);

    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.url).toBe('http://api.test/v1/auth/refresh?lang=ar');
    expect(api.calls[0]?.body).toEqual({ refreshToken: 'token-1' });
    expect(first).toEqual({ kind: 'renewed', session: SESSION });
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it('asks again for a later call and for a different token', async () => {
    const api = fakeApi(() => json(200, SESSION));
    const refresh = createSessionRefresher({ baseUrl: 'http://api.test', fetch: api.fetch });

    await refresh('token-1');
    await Promise.all([refresh('token-1'), refresh('token-2')]);

    expect(api.calls.map((call) => call.body.refreshToken)).toEqual([
      'token-1',
      'token-1',
      'token-2',
    ]);
  });

  it('reports a refused token as expired and anything else as unavailable', async () => {
    const answers: Record<string, Response | Error> = {
      revoked: json(401, { status: 401, code: 'identity.session_expired' }),
      malformed: json(422, { status: 422, code: 'common.validation_failed' }),
      down: json(503, { status: 503, code: 'common.unavailable' }),
      limited: json(429, { status: 429, code: 'common.too_many_requests' }),
      offline: new TypeError('fetch failed'),
    };
    const api = fakeApi((body) => answers[body.refreshToken] ?? json(500, {}));
    const refresh = createSessionRefresher({
      baseUrl: 'http://api.test',
      fetch: api.fetch,
      timeoutMs: 1000,
    });

    expect(await refresh('revoked')).toEqual({ kind: 'expired' });
    expect(await refresh('malformed')).toEqual({ kind: 'expired' });
    expect(await refresh('down')).toEqual({ kind: 'unavailable' });
    expect(await refresh('limited')).toEqual({ kind: 'unavailable' });
    expect(await refresh('offline')).toEqual({ kind: 'unavailable' });
    expect(await refresh('crashed')).toEqual({ kind: 'unavailable' });
    // One attempt each: a refresh token works once, so a retry could never help.
    expect(api.calls).toHaveLength(6);
  });
});
