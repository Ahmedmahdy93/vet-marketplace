import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { TaxRates } from '../../src/modules/platform/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface TaxRateBody {
  id: string;
  taxCategory: string;
  vatPercent: string;
  startsAt: string;
  endsAt: string | null;
  createdBy: string | null;
}

interface TaxRateListBody {
  categories: { taxCategory: string; currentPercent: string | null }[];
  rates: TaxRateBody[];
}

describe('platform: VAT rates and languages', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let ops: SessionBody;
  let admin: SessionBody;

  async function master<T extends pg.QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const client = new pg.Client({
      host: process.env.DB_HOST ?? 'localhost',
      port: Number.parseInt(process.env.DB_PORT ?? '5432', 10),
      user: process.env.DB_MASTER_USER ?? 'vet',
      password: process.env.DB_MASTER_PASSWORD ?? 'vet',
      database: database.name,
    });
    await client.connect();
    try {
      return (await client.query<T>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  const bearer = (session: SessionBody) => ({ Authorization: `Bearer ${session.accessToken}` });

  async function signUp(identifier: string, staffRole: string): Promise<SessionBody> {
    expect(
      (await request(server()).post('/v1/auth/sign-up').send({ identifier, password })).status,
    ).toBe(202);
    const first = await request(server()).post('/v1/auth/sign-in').send({ identifier, password });
    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      (first.body as SessionBody).user.id,
      staffRole,
    ]);
    const response = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier, password });
    expect(response.status).toBe(200);
    return response.body as SessionBody;
  }

  const rates = (who: SessionBody) => request(server()).get('/v1/admin/tax-rates').set(bearer(who));
  const add = (who: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/admin/tax-rates').set(bearer(who)).send(body);

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    ops = await signUp('ops@tax-test.eg', 'ops');
    admin = await signUp('admin@tax-test.eg', 'admin');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('lists the languages to anyone', async () => {
    const response = await request(server()).get('/v1/languages');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      languages: [
        {
          code: 'ar',
          nativeName: 'العربية',
          direction: 'rtl',
          isDefault: true,
          requiredForPublish: true,
        },
        {
          code: 'en',
          nativeName: 'English',
          direction: 'ltr',
          isDefault: false,
          requiredForPublish: true,
        },
      ],
    });
  });

  it('shows ops the launch rates and refuses the public', async () => {
    expect((await request(server()).get('/v1/admin/tax-rates')).status).toBe(401);
    const response = await rates(ops);
    expect(response.status).toBe(200);
    const body = response.body as TaxRateListBody;
    expect(body.categories).toEqual([
      { taxCategory: 'standard', currentPercent: '14.00' },
      { taxCategory: 'exempt', currentPercent: '0.00' },
      { taxCategory: 'reduced', currentPercent: '5.00' },
    ]);
    expect(
      body.rates.map((rate) => [
        rate.taxCategory,
        rate.vatPercent,
        rate.startsAt,
        rate.endsAt,
        rate.createdBy,
      ]),
    ).toEqual([
      ['exempt', '0.00', '2017-07-01', null, null],
      ['reduced', '5.00', '2017-07-01', null, null],
      ['standard', '14.00', '2017-07-01', null, null],
    ]);
    expect(
      (await add(ops, { taxCategory: 'standard', vatPercent: '15', startsAt: '2030-01-01' }))
        .status,
    ).toBe(403);
  });

  it('lets an admin add a rate from a date, ending the current period, and records it', async () => {
    const added = await add(admin, {
      taxCategory: 'standard',
      vatPercent: '15',
      startsAt: '2030-01-01',
    });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      taxCategory: 'standard',
      vatPercent: '15.00',
      startsAt: '2030-01-01',
      endsAt: null,
      createdBy: admin.user.id,
    });
    const body = (await rates(ops)).body as TaxRateListBody;
    expect(body.categories[0]).toEqual({ taxCategory: 'standard', currentPercent: '14.00' });
    expect(
      body.rates
        .filter((rate) => rate.taxCategory === 'standard')
        .map((rate) => [rate.startsAt, rate.endsAt]),
    ).toEqual([
      ['2017-07-01', '2030-01-01'],
      ['2030-01-01', null],
    ]);

    const taxRates = app.get(TaxRates);
    expect((await taxRates.percentOn('standard', '2029-12-31'))?.toJSON()).toBe('14.00');
    expect((await taxRates.percentOn('standard', '2030-01-01'))?.toJSON()).toBe('15.00');
    expect(await taxRates.percentOn('standard', '2017-06-30')).toBeUndefined();
    expect(taxRates.isKnown('reduced')).toBe(true);
    expect(taxRates.isKnown('luxury')).toBe(false);

    const notLater = await add(admin, {
      taxCategory: 'standard',
      vatPercent: '16',
      startsAt: '2029-01-01',
    });
    expect(notLater.status).toBe(422);
    expect(notLater.body).toMatchObject({
      code: 'platform.tax_rate_not_later',
      params: { startsAt: '2030-01-01' },
    });
    expect(
      (await add(admin, { taxCategory: 'luxury', vatPercent: '16', startsAt: '2031-01-01' }))
        .status,
    ).toBe(422);
    expect(
      (await add(admin, { taxCategory: 'standard', vatPercent: 16, startsAt: '2031-01-01' }))
        .status,
    ).toBe(422);
    expect(
      (await add(admin, { taxCategory: 'standard', vatPercent: '16', startsAt: '2031-1-1' }))
        .status,
    ).toBe(422);

    const audit = await master<{ payload: Record<string, unknown>; actor: { userId: string } }>(
      "select payload, actor from platform.outbox_events where event_type = 'platform.AuditRecorded' and aggregate_id = $1",
      [(added.body as TaxRateBody).id],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor).toEqual({ userId: admin.user.id });
    expect(audit[0]?.payload).toEqual({
      action: 'tax_rate.added',
      entityType: 'platform.tax_rate',
      entityId: (added.body as TaxRateBody).id,
      changedFields: ['taxCategory', 'vatPercent', 'startsAt'],
      before: { taxCategory: 'standard', vatPercent: '14.00', startsAt: '2017-07-01' },
      after: { taxCategory: 'standard', vatPercent: '15.00', startsAt: '2030-01-01' },
    });
  });
});
