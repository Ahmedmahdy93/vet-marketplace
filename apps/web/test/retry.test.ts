import { describe, expect, it, vi } from 'vitest';
import { fetchWithRetry, retryDelayMs } from '../src/lib/api/retry';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });

function fakeFetch(...responses: (Response | Error)[]) {
  const calls: Request[] = [];
  const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(new Request(input, init));
    const next = responses.shift() ?? new Error('no response left');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  return { fetch, calls };
}

const noSleep = vi.fn(() => Promise.resolve());

describe('fetchWithRetry', () => {
  it('retries a GET on 503 and honours Retry-After', async () => {
    const { fetch, calls } = fakeFetch(
      json(503, { code: 'common.service_unavailable' }, { 'Retry-After': '2' }),
      json(200, { ok: true }),
    );
    const sleep = vi.fn(() => Promise.resolve());
    const response = await fetchWithRetry({ fetch, sleep })('http://api.test/v1/regions');
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it('gives up after two retries and returns the last answer', async () => {
    const { fetch, calls } = fakeFetch(json(502, {}), json(502, {}), json(502, {}), json(200, {}));
    const response = await fetchWithRetry({ fetch, sleep: noSleep })('http://api.test/v1/regions');
    expect(response.status).toBe(502);
    expect(calls).toHaveLength(3);
  });

  it('does not repeat a POST without an idempotency key', async () => {
    const { fetch, calls } = fakeFetch(json(502, {}), json(200, {}));
    const response = await fetchWithRetry({ fetch, sleep: noSleep })(
      'http://api.test/v1/consents',
      {
        method: 'POST',
        body: '{}',
      },
    );
    expect(response.status).toBe(502);
    expect(calls).toHaveLength(1);
  });

  it('repeats a keyed POST while the key is busy, with the same body', async () => {
    const { fetch, calls } = fakeFetch(
      json(409, { code: 'common.idempotency_key_in_use' }, { 'Retry-After': '1' }),
      json(201, {}),
    );
    const response = await fetchWithRetry({ fetch, sleep: noSleep })('http://api.test/v1/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'k1', 'Content-Type': 'application/json' },
      body: '{"lines":[]}',
    });
    expect(response.status).toBe(201);
    expect(calls).toHaveLength(2);
    expect(await calls[1]?.text()).toBe('{"lines":[]}');
  });

  it('leaves a 409 with another code alone', async () => {
    const { fetch, calls } = fakeFetch(json(409, { code: 'common.version_conflict' }));
    const response = await fetchWithRetry({ fetch, sleep: noSleep })('http://api.test/v1/x', {
      method: 'PATCH',
      headers: { 'Idempotency-Key': 'k1' },
    });
    expect(response.status).toBe(409);
    expect(calls).toHaveLength(1);
  });

  it('retries a GET after a network failure and rethrows when none succeeds', async () => {
    const { fetch } = fakeFetch(
      new TypeError('fetch failed'),
      new TypeError('fetch failed'),
      new TypeError('fetch failed'),
    );
    await expect(
      fetchWithRetry({ fetch, sleep: noSleep })('http://api.test/v1/regions'),
    ).rejects.toThrow('fetch failed');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('aborts an attempt that outlives the timeout', async () => {
    const fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason as Error);
          });
        }),
    );
    const call = fetchWithRetry({ fetch, sleep: noSleep, timeoutMs: 5, retries: 1 })(
      'http://api.test/v1/regions',
    );
    await expect(call).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stops at once when the caller's own signal aborts", async () => {
    const controller = new AbortController();
    const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      controller.abort();
      return Promise.reject(init?.signal?.reason as Error);
    });
    await expect(
      fetchWithRetry({ fetch, sleep: noSleep })('http://api.test/v1/regions', {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('retryDelayMs', () => {
  it('reads seconds and dates from Retry-After, capped at ten seconds', () => {
    const now = Date.parse('2026-12-08T10:00:00Z');
    expect(retryDelayMs('2', 1, now)).toBe(2000);
    expect(retryDelayMs('Tue, 08 Dec 2026 10:00:05 GMT', 1, now)).toBe(5000);
    expect(retryDelayMs('120', 1, now)).toBe(10_000);
    expect(retryDelayMs('Tue, 08 Dec 2026 09:00:00 GMT', 1, now)).toBe(0);
  });

  it('backs off exponentially with jitter otherwise', () => {
    const first = retryDelayMs(null, 1);
    const second = retryDelayMs(null, 2);
    expect(first).toBeGreaterThanOrEqual(300);
    expect(first).toBeLessThan(400);
    expect(second).toBeGreaterThanOrEqual(600);
    expect(second).toBeLessThan(700);
    expect(retryDelayMs('soon', 1)).toBeGreaterThanOrEqual(300);
  });
});
