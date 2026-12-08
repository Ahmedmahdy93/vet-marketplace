import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../src/lib/api/client';
import {
  ApiError,
  fallbackMessageKey,
  networkProblem,
  problemFrom,
  unwrap,
} from '../src/lib/api/problem';

function recordingFetch(response: Response | (() => Response)) {
  const calls: Request[] = [];
  const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push(request);
    return Promise.resolve(typeof response === 'function' ? response() : response);
  });
  return { fetch, calls };
}

const regions = () =>
  new Response(JSON.stringify({ regions: [{ code: 'EG-C', name: 'القاهرة' }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

describe('createApiClient', () => {
  it('sends the language on every request, as a query parameter and a header', async () => {
    const { fetch, calls } = recordingFetch(regions);
    const api = createApiClient({ baseUrl: 'http://api.test', lang: 'ar', fetch });
    const { data } = await api.GET('/v1/regions');
    expect(data?.regions[0]?.code).toBe('EG-C');
    const request = calls[0];
    expect(request?.url).toBe('http://api.test/v1/regions?lang=ar');
    expect(request?.headers.get('Accept-Language')).toBe('ar');
    expect(request?.headers.get('Accept')).toContain('application/problem+json');
  });

  it('lets the UI language win over a stray lang parameter, and adds the token and visitor id when given', async () => {
    const { fetch, calls } = recordingFetch(regions);
    const api = createApiClient({
      baseUrl: 'http://api.test',
      lang: 'en',
      accessToken: 'token-1',
      visitorId: 'visitor_1234',
      fetch,
    });
    await api.GET('/v1/regions', { params: { query: { lang: 'ar' } } });
    const request = calls[0];
    expect(new URL(request?.url ?? '').searchParams.getAll('lang')).toEqual(['en']);
    expect(request?.headers.get('Authorization')).toBe('Bearer token-1');
    expect(request?.headers.get('X-Visitor-Id')).toBe('visitor_1234');
  });

  it('posts JSON bodies', async () => {
    const { fetch, calls } = recordingFetch(() => new Response(null, { status: 204 }));
    const api = createApiClient({ baseUrl: 'http://api.test/', lang: 'ar', fetch });
    const { response } = await api.POST('/v1/consents', {
      body: {
        visitorId: 'visitor_1234',
        purpose: 'analytics',
        granted: true,
        policyVersion: '2026-12',
      },
    });
    expect(response.status).toBe(204);
    const request = calls[0];
    expect(request?.method).toBe('POST');
    expect(request?.headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse((await request?.text()) ?? '{}')).toEqual({
      visitorId: 'visitor_1234',
      purpose: 'analytics',
      granted: true,
      policyVersion: '2026-12',
    });
  });
});

describe('unwrap', () => {
  const problem = {
    type: '/problems/organizations.invite_invalid',
    title: 'الدعوة غير صالحة',
    status: 422,
    detail: 'انتهت صلاحية الدعوة.',
    code: 'organizations.invite_invalid',
    requestId: '019b1b2c-0000-7000-8000-000000000001',
  };

  it('returns the data of a successful call', async () => {
    const { fetch } = recordingFetch(regions);
    const api = createApiClient({ baseUrl: 'http://api.test', lang: 'ar', fetch });
    const data = await unwrap(api.GET('/v1/regions'));
    expect(data.regions).toHaveLength(1);
  });

  it('throws an ApiError carrying the API’s problem details and the request id as digest', async () => {
    const { fetch } = recordingFetch(
      () =>
        new Response(JSON.stringify(problem), {
          status: 422,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
    );
    const api = createApiClient({ baseUrl: 'http://api.test', lang: 'ar', fetch });
    const failure = await unwrap(
      api.POST('/v1/invites/accept', { body: { code: 'x'.repeat(22) } }),
    ).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    const apiError = failure as ApiError;
    expect(apiError.problem).toMatchObject({
      status: 422,
      code: 'organizations.invite_invalid',
      detail: 'انتهت صلاحية الدعوة.',
      requestId: problem.requestId,
    });
    expect(apiError.digest).toBe(problem.requestId);
    expect(apiError.message).toBe('الدعوة غير صالحة');
  });

  it('maps a network failure to web.network', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
    const api = createApiClient({ baseUrl: 'http://api.test', lang: 'ar', fetch, retries: 0 });
    const failure = await unwrap(api.GET('/v1/regions')).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).problem).toEqual({ status: 0, code: 'web.network' });
  });
});

describe('problemFrom', () => {
  it('maps a bare status to an http code and takes the request id from the header', () => {
    const response = new Response('<html>Too Many Requests</html>', {
      status: 429,
      headers: { 'Content-Type': 'text/html', 'X-Request-Id': 'req-1' },
    });
    expect(problemFrom(response, '<html>Too Many Requests</html>')).toEqual({
      status: 429,
      code: 'http.429',
      requestId: 'req-1',
    });
  });

  it('reads whatever problem fields a JSON body has', () => {
    const response = new Response(null, { status: 403 });
    expect(
      problemFrom(response, {
        title: 'Forbidden',
        detail: 'No.',
        errors: [{ code: 'x', detail: 'y' }],
      }),
    ).toEqual({
      status: 403,
      code: 'http.403',
      title: 'Forbidden',
      detail: 'No.',
      errors: [{ code: 'x', detail: 'y' }],
    });
  });

  it('tells a timeout from other network failures', () => {
    expect(networkProblem(new DOMException('timed out', 'TimeoutError'))).toEqual({
      status: 0,
      code: 'web.timeout',
    });
    expect(networkProblem(new TypeError('fetch failed'))).toEqual({
      status: 0,
      code: 'web.network',
    });
  });

  it('picks the fallback message by status', () => {
    expect(fallbackMessageKey({ status: 0, code: 'web.timeout' })).toBe('timeout');
    expect(fallbackMessageKey({ status: 0, code: 'web.network' })).toBe('network');
    expect(fallbackMessageKey({ status: 401, code: 'common.unauthenticated' })).toBe(
      'unauthenticated',
    );
    expect(fallbackMessageKey({ status: 403, code: 'common.forbidden' })).toBe('forbidden');
    expect(fallbackMessageKey({ status: 404, code: 'common.not_found' })).toBe('notFound');
    expect(fallbackMessageKey({ status: 429, code: 'http.429' })).toBe('tooMany');
    expect(fallbackMessageKey({ status: 503, code: 'http.503' })).toBe('unavailable');
    expect(fallbackMessageKey({ status: 422, code: 'common.validation_failed' })).toBe('unknown');
  });
});
