import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { ProblemDetails } from '@vet/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, type MockInstance, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OrganizationAccess } from '../../src/modules/organizations/index.js';
import { SellerAccess } from '../../src/modules/sellers/index.js';
import { openApiDocument } from '../../src/openapi/document.js';
import type { Principal } from '../../src/shared/auth/index.js';
import { uuidv7 } from '../../src/shared/ids/uuidv7.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type Method = (typeof METHODS)[number];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

/** The part of JSON Schema the request bodies use. */
interface Schema {
  readonly $ref?: string;
  readonly type?: string | readonly string[];
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly required?: readonly string[];
  readonly items?: Schema;
  readonly minItems?: number;
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly format?: string;
  readonly pattern?: string;
  readonly minLength?: number;
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
  readonly anyOf?: readonly Schema[];
  readonly oneOf?: readonly Schema[];
}

interface ScopedRoute {
  readonly method: Method;
  readonly path: string;
  readonly scope: 'organization' | 'seller';
  readonly body: Schema | undefined;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * A value the route's schema accepts, so that the request reaches the handler: only the
 * required fields, each the simplest value its type, format or pattern allows.
 */
function sample(schema: Schema, components: Readonly<Record<string, Schema>>): unknown {
  if (schema.$ref !== undefined) {
    const target = components[schema.$ref.replace('#/components/schemas/', '')];
    if (target === undefined) throw new Error(`Unknown schema ${schema.$ref}`);
    return sample(target, components);
  }
  if (schema.const !== undefined) return schema.const;
  if (schema.enum !== undefined) return schema.enum[0];
  const options = schema.anyOf ?? schema.oneOf;
  if (options !== undefined) {
    const option = options.find((candidate) => candidate.type !== 'null') ?? options[0];
    if (option === undefined) throw new Error('An empty union');
    return sample(option, components);
  }
  const type =
    typeof schema.type === 'string' || schema.type === undefined
      ? schema.type
      : schema.type.find((candidate) => candidate !== 'null');
  switch (type) {
    case 'object':
      return Object.fromEntries(
        (schema.required ?? []).map((key) => [
          key,
          sample(schema.properties?.[key] ?? {}, components),
        ]),
      );
    case 'array':
      return Array.from({ length: schema.minItems ?? 0 }, () =>
        sample(schema.items ?? {}, components),
      );
    case 'integer':
    case 'number':
      return schema.minimum ?? (schema.exclusiveMinimum ?? 0) + 1;
    case 'boolean':
      return true;
    case 'string':
      return sampleString(schema);
    default:
      throw new Error(`No sample for ${JSON.stringify(schema)}`);
  }
}

function sampleString(schema: Schema): string {
  const value = ((): string => {
    if (schema.format === 'uuid') return uuidv7();
    if (schema.format === 'date') return new Date().toISOString().slice(0, 10);
    if (schema.format === 'date-time') return new Date(Date.now() + DAY).toISOString();
    const pattern = schema.pattern;
    if (pattern === undefined) return 'Sample text'.padEnd(schema.minLength ?? 0, '.');
    // An upload key: `<prefix>/<yyyy>/<mm>/<uuid>.<ext>`.
    const upload = /^\^([a-z-]+)\\\/\[0-9\]\{4\}.*\\\.\(([a-z]+)/.exec(pattern);
    if (upload !== null) return `${upload[1] ?? ''}/2026/12/${uuidv7()}.${upload[2] ?? ''}`;
    if (pattern.startsWith('^-?[0-9]')) return '10.00';
    if (pattern.startsWith('^EG-')) return 'EG-C';
    if (pattern.startsWith('^[0-9]{8,14}')) return '12345678';
    if (pattern.startsWith('^[!-~]')) return 'REF-1';
    throw new Error(`No sample for the pattern ${pattern}`);
  })();
  if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) {
    throw new Error(`The sample ${value} does not match ${schema.pattern}`);
  }
  return value;
}

/**
 * Bodies the schema alone does not make valid (rules checked in code): what each route needs
 * on top of the sample so that it is refused for who calls it, not for what was sent.
 */
const BODY_OVERRIDES: Readonly<Record<string, Record<string, unknown>>> = {};

describe('every route under an organization or a store refuses outsiders', () => {
  let database: TestDatabase;
  let app: INestApplication;
  let document: OpenAPIObject;
  let routes: ScopedRoute[];
  let organizationAccess: MockInstance<OrganizationAccess['require']>;
  let sellerAccess: MockInstance<SellerAccess['require']>;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let owner: SessionBody;
  let outsider: SessionBody;
  let organizationId: string;
  let sellerId: string;

  async function signUp(identifier: string): Promise<SessionBody> {
    await request(server()).post('/v1/auth/sign-up').send({ identifier, password });
    const response = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier, password });
    expect(response.status).toBe(200);
    return response.body as SessionBody;
  }

  const bearer = (session: SessionBody): Record<string, string> => ({
    Authorization: `Bearer ${session.accessToken}`,
  });

  async function createOrganization(session: SessionBody, name: string): Promise<string> {
    const response = await request(server())
      .post('/v1/organizations')
      .set(bearer(session))
      .send({ name, buyerType: 'clinic' });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  async function createSeller(session: SessionBody, name: string): Promise<string> {
    const response = await request(server())
      .post('/v1/sellers')
      .set(bearer(session))
      .send({
        name,
        legalName: `${name} LLC`,
        commercialRegisterNumber: '123456',
        taxNumber: '123-456-789',
        regionCode: 'EG-C',
        city: 'Cairo',
        addressLine: '12 Nile Street, Maadi',
      });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  const label = (route: ScopedRoute): string => `${route.method.toUpperCase()} ${route.path}`;

  /** The route's URL with the organization and store under test, and new ids for the rest. */
  const urlOf = (route: ScopedRoute): string =>
    route.path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
      if (name === 'organizationId') return organizationId;
      if (name === 'sellerId') return sellerId;
      // A member of the organization or store, for the routes about one.
      if (name === 'userId') return owner.user.id;
      return uuidv7();
    });

  const call = (route: ScopedRoute, session: SessionBody): request.Test => {
    const pending = request(server())
      [route.method](urlOf(route))
      .set(bearer(session))
      .set('Idempotency-Key', `membership-${uuidv7()}`);
    if (route.body === undefined) return pending;
    const components = (document.components?.schemas ?? {}) as Record<string, Schema>;
    const body = {
      ...(sample(route.body, components) as Record<string, unknown>),
      ...BODY_OVERRIDES[label(route)],
    };
    return pending.send(body);
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    document = openApiDocument(app);
    routes = Object.entries(document.paths).flatMap(([path, item]) =>
      METHODS.flatMap((method): ScopedRoute[] => {
        const operation = item[method];
        if (operation === undefined || path.startsWith('/v1/admin/')) return [];
        const scope = path.includes('{organizationId}')
          ? 'organization'
          : path.includes('{sellerId}')
            ? 'seller'
            : undefined;
        if (scope === undefined) return [];
        const requestBody = operation.requestBody as
          { content?: Record<string, { schema: Schema }> } | undefined;
        const content = requestBody?.content;
        return [{ method, path, scope, body: content?.['application/json']?.schema }];
      }),
    );
    organizationAccess = vi.spyOn(app.get(OrganizationAccess), 'require');
    sellerAccess = vi.spyOn(app.get(SellerAccess), 'require');

    owner = await signUp('owner@membership-test.eg');
    outsider = await signUp('outsider@membership-test.eg');
    organizationId = await createOrganization(owner, 'عيادة الأمل');
    sellerId = await createSeller(owner, 'Nile Vet Supplies');
    // The outsider has an organization and a store of their own: signed in, on a team, just
    // not on these.
    await createOrganization(outsider, 'عيادة أخرى');
    await createSeller(outsider, 'Delta Vet Supplies');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('answers 404 to anyone off the team, after asking whether they are on it', async () => {
    expect(routes.length).toBeGreaterThan(100);
    const failures: string[] = [];
    for (const route of routes) {
      organizationAccess.mockClear();
      sellerAccess.mockClear();
      const response = await call(route, outsider);
      const problem = response.body as ProblemDetails;
      const [spy, target] =
        route.scope === 'organization'
          ? [organizationAccess, organizationId]
          : [sellerAccess, sellerId];
      const asked = spy.mock.calls.some(
        ([principal, id]: [Principal, string, ...unknown[]]) =>
          principal.userId === outsider.user.id && id === target,
      );
      if (response.status !== 404 || problem.code !== 'common.not_found' || !asked) {
        const detail = problem.errors?.map((error) => `${error.pointer ?? ''} ${error.code}`);
        failures.push(
          `${label(route)}: ${String(response.status)} ${problem.code}${asked ? '' : ' (membership not asked)'} ${JSON.stringify(detail ?? [])}`,
        );
      }
    }
    expect(failures).toEqual([]);
  });

  it('answers the team on the same reads, so the 404 above is about who called', async () => {
    const reads = routes.filter(
      (route) => route.method === 'get' && !/\{(?!organizationId|sellerId)[^}]+\}/.test(route.path),
    );
    expect(reads.length).toBeGreaterThan(20);
    const failures: string[] = [];
    for (const route of reads) {
      const response = await call(route, owner);
      if (response.status !== 200) {
        failures.push(
          `${label(route)}: ${String(response.status)} ${(response.body as ProblemDetails).code}`,
        );
      }
    }
    expect(failures).toEqual([]);
  });
});
