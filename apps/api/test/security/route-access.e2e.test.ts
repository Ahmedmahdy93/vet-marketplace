import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject, OperationObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { ProblemDetails } from '@vet/contracts';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { openApiDocument } from '../../src/openapi/document.js';
import {
  AccessTokens,
  type RouteAccess,
  routeHandlers,
  type StaffRole,
} from '../../src/shared/auth/index.js';
import { uuidv7 } from '../../src/shared/ids/uuidv7.js';

type App = Parameters<typeof request>[0];
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type Method = (typeof METHODS)[number];

interface Route {
  readonly method: Method;
  /** As documented, `/v1/orders/{orderId}`. */
  readonly path: string;
  readonly access: RouteAccess;
}

/**
 * The routes anyone may call without a token. Each one is a decision: a route added here on
 * purpose, never by forgetting a decorator (every route needs a token unless it is `@Public()`).
 */
const PUBLIC_ROUTES = [
  'GET /v1/catalog/brands',
  'GET /v1/catalog/brands/{slug}',
  'GET /v1/catalog/categories',
  'GET /v1/catalog/categories/{slug}',
  'GET /v1/catalog/products',
  'GET /v1/catalog/products/{slug}',
  'GET /v1/catalog/species',
  'GET /v1/features',
  'GET /v1/health',
  'GET /v1/languages',
  'GET /v1/offers',
  'GET /v1/offers/best',
  'GET /v1/regions',
  'GET /v1/search',
  'POST /v1/auth/otp/request',
  'POST /v1/auth/otp/verify',
  'POST /v1/auth/password-reset/confirm',
  'POST /v1/auth/password-reset/request',
  'POST /v1/auth/refresh',
  'POST /v1/auth/sign-in',
  'POST /v1/auth/sign-in/apple',
  'POST /v1/auth/sign-in/google',
  'POST /v1/auth/sign-up',
  'POST /v1/consents',
  'POST /v1/product-views',
];

const label = (route: Route): string => `${route.method.toUpperCase()} ${route.path}`;

function routesOf(document: OpenAPIObject): Route[] {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    METHODS.flatMap((method) => {
      const operation = item[method] as
        (OperationObject & { 'x-access'?: RouteAccess }) | undefined;
      if (operation === undefined) return [];
      const access = operation['x-access'];
      if (access === undefined) throw new Error(`${method} ${path} has no x-access`);
      return [{ method, path, access }];
    }),
  );
}

/** Runs the checks a few dozen at a time and returns what each one found wrong. */
async function inBatches<T>(
  items: readonly T[],
  check: (item: T) => Promise<string | undefined>,
): Promise<string[]> {
  const found: string[] = [];
  for (let start = 0; start < items.length; start += 25) {
    const results = await Promise.all(items.slice(start, start + 25).map(check));
    found.push(...results.filter((result): result is string => result !== undefined));
  }
  return found;
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('who may call each route', () => {
  let app: INestApplication;
  let document: OpenAPIObject;
  let routes: Route[];
  let tokens: AccessTokens;
  const server = (): App => app.getHttpServer() as App;
  // Any value routes the request: the guard answers before a parameter is read.
  const id = uuidv7();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Every route takes several tries here; the rate limits are not what is tested.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    document = openApiDocument(app);
    routes = routesOf(document);
    tokens = app.get(AccessTokens);
  });

  afterAll(async () => {
    await app.close();
  });

  const tokenFor = async (roles: StaffRole[], now?: Date): Promise<string> => {
    const principal = { userId: uuidv7(), sessionId: uuidv7(), roles, language: 'en' as const };
    return (await tokens.issue(principal, now)).token;
  };

  /** Calls a route the way a client would, with an empty JSON body on writes. */
  const call = (route: Route, authorization?: string): request.Test => {
    const url = route.path.replace(/\{[^}]+\}/g, id);
    const pending = request(server())[route.method](url);
    if (authorization !== undefined) pending.set('Authorization', authorization);
    return route.method === 'get' || route.method === 'delete' ? pending : pending.send({});
  };

  it('documents who may call every route handler, from the decorators the guard reads', () => {
    const operationIds = Object.values(document.paths).flatMap((item) =>
      METHODS.flatMap((method) => item[method]?.operationId ?? []),
    );
    expect(new Set(operationIds).size).toBe(operationIds.length);
    expect(routes).toHaveLength(routeHandlers(app).length);
    for (const route of routes) {
      const operation = document.paths[route.path]?.[route.method];
      // The bearer scheme is named exactly where a token is needed.
      expect(operation?.security, label(route)).toEqual(
        route.access === 'public' ? undefined : [{ bearer: [] }],
      );
    }
  });

  it('keeps the routes anyone may call to the agreed list', () => {
    const open = routes.filter((route) => route.access === 'public').map(label);
    expect(open.sort()).toEqual([...PUBLIC_ROUTES].sort());
  });

  it('keeps the staff roles to /v1/admin, and every /v1/admin route to staff', () => {
    for (const route of routes) {
      const staff = route.access === 'ops' || route.access === 'admin';
      expect(staff, label(route)).toBe(route.path.startsWith('/v1/admin/'));
    }
  });

  it('refuses every other route without a valid access token (401)', async () => {
    const userId = uuidv7();
    const claims = { sid: uuidv7(), roles: ['admin'], lang: 'en' };
    const anotherKey = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer('vet-api')
      .setAudience('vet-api')
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(new TextEncoder().encode('not-the-api-secret-but-long-enough-for-hs256'));
    const inAMinute = Math.floor(Date.now() / 1000) + 60;
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
      ...claims,
      sub: userId,
      iss: 'vet-api',
      aud: 'vet-api',
      exp: inAMinute,
    })}.`;
    const valid = await tokenFor(['admin']);
    const [header = '', , signature = ''] = valid.split('.');
    const tampered = `${header}.${base64url({ sub: userId, ...claims, exp: inAMinute })}.${signature}`;
    const expired = await tokenFor(['admin'], new Date(Date.now() - 60 * 60 * 1000));

    const attempts: [string, string | undefined, string][] = [
      ['no token', undefined, 'common.unauthenticated'],
      ['not a token', 'Bearer not-a-token', 'common.unauthenticated'],
      [
        'another scheme',
        `Basic ${Buffer.from('admin:admin').toString('base64')}`,
        'common.unauthenticated',
      ],
      ['signed with another key', `Bearer ${anotherKey}`, 'common.unauthenticated'],
      ['unsigned (alg none)', `Bearer ${unsigned}`, 'common.unauthenticated'],
      ['claims changed after signing', `Bearer ${tampered}`, 'common.unauthenticated'],
      ['expired', `Bearer ${expired}`, 'identity.token_expired'],
    ];
    const guarded = routes.filter((route) => route.access !== 'public');
    expect(guarded.length).toBeGreaterThan(200);
    const letThrough = await inBatches(
      guarded.flatMap((route) => attempts.map((attempt) => ({ route, attempt }))),
      async ({ route, attempt: [attempt, authorization, code] }) => {
        const res = await call(route, authorization);
        const body = res.body as ProblemDetails;
        return res.status === 401 && body.code === code
          ? undefined
          : `${label(route)} with ${attempt}: ${String(res.status)} ${body.code}`;
      },
    );
    expect(letThrough).toEqual([]);
  }, 60_000);

  it('refuses staff routes to accounts without the role, and admin routes to ops (403)', async () => {
    const customer = `Bearer ${await tokenFor([])}`;
    const ops = `Bearer ${await tokenFor(['ops'])}`;
    const staffRoutes = routes.filter(
      (route) => route.access === 'ops' || route.access === 'admin',
    );
    expect(staffRoutes.length).toBeGreaterThan(100);
    const letThrough = await inBatches(
      staffRoutes.flatMap((route) =>
        (route.access === 'admin' ? [customer, ops] : [customer]).map((authorization) => ({
          route,
          authorization,
        })),
      ),
      async ({ route, authorization }) => {
        const res = await call(route, authorization);
        const body = res.body as ProblemDetails;
        if (res.status === 403 && body.code === 'common.forbidden') return undefined;
        const who = authorization === ops ? 'ops' : 'a customer';
        return `${label(route)} by ${who}: ${String(res.status)} ${body.code}`;
      },
    );
    expect(letThrough).toEqual([]);
  }, 60_000);
});
