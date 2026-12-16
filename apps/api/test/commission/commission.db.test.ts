import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Money, Percent } from '@vet/money';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { monthsAfter } from '../../src/modules/commission/domain/period.js';
import { CommissionRates } from '../../src/modules/commission/index.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  version: number;
}

interface TermBody {
  id: string;
  parentId: string | null;
}

interface PeriodBody {
  id: string;
  sellerId: string;
  categoryId?: string | null;
  commissionPercent: string;
  startsAt: string;
  endsAt: string | null;
  reason: string | null;
  createdBy: string | null;
  endedBy: string | null;
}

interface TermsBody {
  agreements: PeriodBody[];
  promoPeriods: PeriodBody[];
  inEffect: { commissionPercent: string; source: { kind: string; id: string | null } };
}

interface ProblemBody {
  code: string;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const storeApplication = {
  name: 'Grepti Store',
  legalName: 'Grepti LLC',
  commercialRegisterNumber: '111111',
  taxNumber: '111222333',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '1 Platform Street',
  isPlatform: true,
};

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
};

/** Within a few seconds of `expected`: the database's clock against this process's. */
function closeTo(iso: string | null, expected: number, toleranceMs = 5_000): boolean {
  return iso !== null && Math.abs(new Date(iso).getTime() - expected) <= toleranceMs;
}

describe('commission terms: agreements, promo periods and the percent in effect', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let nileOwner: SessionBody;
  let stranger: SessionBody;
  let store: SellerBody;
  let nile: SellerBody;
  let nileApprovedAt: Date;
  let medicines: TermBody;
  let antibiotics: TermBody;
  let food: TermBody;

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

  async function signIn(identifier: string): Promise<SessionBody> {
    const response = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier, password });
    expect(response.status).toBe(200);
    return response.body as SessionBody;
  }

  async function signUp(identifier: string, staffRole?: string): Promise<SessionBody> {
    expect(
      (await request(server()).post('/v1/auth/sign-up').send({ identifier, password })).status,
    ).toBe(202);
    const session = await signIn(identifier);
    if (staffRole === undefined) return session;
    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      session.user.id,
      staffRole,
    ]);
    return signIn(identifier);
  }

  async function approve(id: string): Promise<SellerBody> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (current.body as SellerBody).version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerBody;
  }

  /** Hands the seller's approval event to this module's consumer, as the worker would; answers when the approval happened. */
  async function deliverApproval(sellerId: string): Promise<Date> {
    const rows = await master<{
      id: string;
      event_type: string;
      schema_version: number;
      aggregate_type: string;
      aggregate_id: string;
      sequence_number: string;
      payload: Record<string, unknown>;
      occurred_at: Date;
    }>(
      "select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at from sellers.outbox_events where aggregate_id = $1 and event_type = 'sellers.SellerApproved'",
      [sellerId],
    );
    const row = rows[0];
    if (row === undefined) throw new Error(`seller ${sellerId} has no approval event`);
    await app.get(OnSellerApproved).handle({
      id: row.id,
      type: row.event_type,
      schemaVersion: row.schema_version,
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      sequenceNumber: Number(row.sequence_number),
      payload: row.payload,
      actor: null,
      requestContext: null,
      occurredAt: row.occurred_at.toISOString(),
    });
    return row.occurred_at;
  }

  async function category(name: string, parentId: string | null): Promise<TermBody> {
    const response = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({
        ...(parentId === null ? {} : { parentId }),
        translations: {
          ar: { name: `${name} بالعربية` },
          en: { name },
        },
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as TermBody;
  }

  const view = (who: SessionBody, sellerId: string) =>
    request(server()).get(`/v1/admin/sellers/${sellerId}/commission`).set(bearer(who));
  const setAgreement = (sellerId: string, body: Record<string, unknown>, who = admin) =>
    request(server())
      .post(`/v1/admin/sellers/${sellerId}/commission/agreements`)
      .set(bearer(who))
      .send(body);
  const endAgreement = (sellerId: string, id: string) =>
    request(server())
      .post(`/v1/admin/sellers/${sellerId}/commission/agreements/${id}/end`)
      .set(bearer(admin));
  const addPromo = (sellerId: string, body: Record<string, unknown>) =>
    request(server())
      .post(`/v1/admin/sellers/${sellerId}/commission/promo-periods`)
      .set(bearer(admin))
      .send(body);
  const endPromo = (sellerId: string, id: string) =>
    request(server())
      .post(`/v1/admin/sellers/${sellerId}/commission/promo-periods/${id}/end`)
      .set(bearer(admin));
  const auditActions = async (sellerId: string): Promise<string[]> =>
    (
      await master<{ action: string }>(
        "select payload->>'action' as action from commission.outbox_events where event_type = 'commission.AuditRecorded' and aggregate_id in (select id from commission.agreements where seller_id = $1::uuid union select id from commission.promo_periods where seller_id = $1::uuid) order by occurred_at, id",
        [sellerId],
      )
    ).map((row) => row.action);

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@commission-test.eg', 'admin');
    ops = await signUp('ops@commission-test.eg', 'ops');
    nileOwner = await signUp('nile@commission-test.eg');
    stranger = await signUp('stranger@commission-test.eg');

    medicines = await category('Medicines', null);
    antibiotics = await category('Antibiotics', medicines.id);
    food = await category('Food', null);

    const created = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    store = await approve((created.body as SellerBody).id);
    await deliverApproval(store.id);

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    nile = await approve((applied.body as SellerBody).id);
    nileApprovedAt = await deliverApproval(nile.id);
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let launchPromo: PeriodBody;
  let original: PeriodBody;
  let afterPromo: Date;

  it('opens the terms of an approved seller from the platform settings, once', async () => {
    const response = await view(admin, nile.id);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const terms = response.body as TermsBody;
    expect(terms.agreements).toHaveLength(1);
    expect(terms.promoPeriods).toHaveLength(1);
    [original] = terms.agreements as [PeriodBody];
    [launchPromo] = terms.promoPeriods as [PeriodBody];
    expect(original).toMatchObject({
      sellerId: nile.id,
      categoryId: null,
      commissionPercent: '5.00',
      startsAt: nileApprovedAt.toISOString(),
      endsAt: null,
      reason: null,
      createdBy: null,
      endedBy: null,
    });
    expect(launchPromo).toMatchObject({
      sellerId: nile.id,
      commissionPercent: '0.00',
      startsAt: nileApprovedAt.toISOString(),
      endsAt: monthsAfter(nileApprovedAt, 3).toISOString(),
      createdBy: null,
    });
    expect(terms.inEffect).toEqual({
      commissionPercent: '0.00',
      source: { kind: 'promo', id: launchPromo.id },
    });
    afterPromo = new Date(new Date(launchPromo.endsAt ?? '').getTime() + 1000);

    // A redelivered approval changes nothing.
    await deliverApproval(nile.id);
    const again = (await view(admin, nile.id)).body as TermsBody;
    expect(again.agreements).toHaveLength(1);
    expect(again.promoPeriods).toHaveLength(1);

    // The platform's own store: 0% and no promo.
    const storeTerms = (await view(admin, store.id)).body as TermsBody;
    expect(storeTerms.agreements).toHaveLength(1);
    expect(storeTerms.agreements[0]).toMatchObject({ categoryId: null, commissionPercent: '0.00' });
    expect(storeTerms.promoPeriods).toHaveLength(0);
    expect(storeTerms.inEffect).toEqual({
      commissionPercent: '0.00',
      source: { kind: 'agreement', id: storeTerms.agreements[0]?.id },
    });

    expect(await auditActions(nile.id)).toEqual(['agreement.set', 'promo_period.set']);
  });

  let medicinesAgreement: PeriodBody;
  let antibioticsAgreement: PeriodBody;

  it('answers the percent for a category through its parents once the promo is over', async () => {
    const rates = app.get(CommissionRates);
    expect(await rates.rateFor(nile.id, antibiotics.id)).toEqual({
      percent: Percent.zero(),
      source: { kind: 'promo', id: launchPromo.id },
    });
    expect(await rates.rateFor(nile.id, antibiotics.id, afterPromo)).toEqual({
      percent: Percent.of('5.00'),
      source: { kind: 'agreement', id: original.id },
    });

    const forMedicines = await setAgreement(nile.id, {
      categoryId: medicines.id,
      commissionPercent: '8.00',
      reason: 'Medicines carry the licence costs',
    });
    expect(forMedicines.status, JSON.stringify(forMedicines.body)).toBe(201);
    medicinesAgreement = forMedicines.body as PeriodBody;
    expect(medicinesAgreement).toMatchObject({
      categoryId: medicines.id,
      commissionPercent: '8.00',
      endsAt: null,
      reason: 'Medicines carry the licence costs',
      createdBy: admin.user.id,
    });
    expect(closeTo(medicinesAgreement.startsAt, Date.now())).toBe(true);
    expect(await rates.rateFor(nile.id, antibiotics.id, afterPromo)).toEqual({
      percent: Percent.of('8.00'),
      source: { kind: 'agreement', id: medicinesAgreement.id },
    });

    const forAntibiotics = await setAgreement(nile.id, {
      categoryId: antibiotics.id,
      commissionPercent: '6.50',
    });
    expect(forAntibiotics.status).toBe(201);
    antibioticsAgreement = forAntibiotics.body as PeriodBody;
    const rateMap = await rates.ratesFor(nile.id, [antibiotics.id, food.id, null], afterPromo);
    expect(rateMap.get(antibiotics.id)).toEqual({
      percent: Percent.of('6.50'),
      source: { kind: 'agreement', id: antibioticsAgreement.id },
    });
    expect(rateMap.get(food.id)).toEqual({
      percent: Percent.of('5.00'),
      source: { kind: 'agreement', id: original.id },
    });
    expect(rateMap.get(null)).toEqual({
      percent: Percent.of('5.00'),
      source: { kind: 'agreement', id: original.id },
    });
    // The medicines agreement still stands beside the one for antibiotics.
    expect(await rates.rateFor(nile.id, medicines.id, afterPromo)).toMatchObject({
      source: { id: medicinesAgreement.id },
    });

    // A seller without terms gets the platform default.
    expect(await rates.rateFor(randomUUID(), antibiotics.id)).toEqual({
      percent: Percent.of('5.00'),
      source: { kind: 'default', id: null },
    });
    expect(rates.commissionOn(Money.of('100.33'), Percent.of('6.50')).toJSON()).toBe('6.52');
  });

  let planned: PeriodBody;
  let current: PeriodBody;

  it('replaces the percent from a later time or from now, keeping the history', async () => {
    const rates = app.get(CommissionRates);
    const tomorrow = new Date(Date.now() + DAY);
    const plannedResponse = await setAgreement(nile.id, {
      commissionPercent: '7.00',
      startsAt: tomorrow.toISOString(),
      reason: 'Volume deal',
    });
    expect(plannedResponse.status, JSON.stringify(plannedResponse.body)).toBe(201);
    planned = plannedResponse.body as PeriodBody;
    expect(planned).toMatchObject({
      categoryId: null,
      commissionPercent: '7.00',
      startsAt: tomorrow.toISOString(),
      endsAt: null,
    });
    let terms = (await view(admin, nile.id)).body as TermsBody;
    expect(terms.agreements.find((row) => row.id === original.id)).toMatchObject({
      endsAt: tomorrow.toISOString(),
      endedBy: admin.user.id,
    });
    expect(await rates.rateFor(nile.id, null, afterPromo)).toMatchObject({
      percent: Percent.of('7.00'),
      source: { id: planned.id },
    });
    expect(await rates.rateFor(nile.id, null, new Date(tomorrow.getTime() - MINUTE))).toMatchObject(
      { source: { id: launchPromo.id } },
    );

    // From now: the planned row is withdrawn, the one in effect ends now.
    const currentResponse = await setAgreement(nile.id, { commissionPercent: '6.00' });
    expect(currentResponse.status, JSON.stringify(currentResponse.body)).toBe(201);
    current = currentResponse.body as PeriodBody;
    expect(closeTo(current.startsAt, Date.now())).toBe(true);
    terms = (await view(admin, nile.id)).body as TermsBody;
    const plannedNow = terms.agreements.find((row) => row.id === planned.id);
    expect(plannedNow?.endsAt).toBe(plannedNow?.startsAt);
    const originalNow = terms.agreements.find((row) => row.id === original.id);
    expect(originalNow?.endsAt).toBe(current.startsAt);
    expect(terms.agreements.map((row) => row.id)).toEqual([
      planned.id,
      current.id,
      antibioticsAgreement.id,
      medicinesAgreement.id,
      original.id,
    ]);
    expect(await rates.rateFor(nile.id, food.id, afterPromo)).toEqual({
      percent: Percent.of('6.00'),
      source: { kind: 'agreement', id: current.id },
    });

    // A start a few seconds back still means now; minutes back is history.
    const slightlyLate = await setAgreement(nile.id, {
      categoryId: food.id,
      commissionPercent: '4.00',
      startsAt: new Date(Date.now() - 10_000).toISOString(),
    });
    expect(slightlyLate.status, JSON.stringify(slightlyLate.body)).toBe(201);
    expect(closeTo((slightlyLate.body as PeriodBody).startsAt, Date.now())).toBe(true);
    const past = await setAgreement(nile.id, {
      commissionPercent: '9.00',
      startsAt: new Date(Date.now() - 2 * MINUTE).toISOString(),
    });
    expect(past.status).toBe(422);
    expect((past.body as ProblemBody).code).toBe('commission.start_in_past');
    const unknownCategory = await setAgreement(nile.id, {
      categoryId: randomUUID(),
      commissionPercent: '9.00',
    });
    expect(unknownCategory.status).toBe(422);
    expect((unknownCategory.body as ProblemBody).code).toBe('commission.unknown_category');
    const unknownSeller = await setAgreement(randomUUID(), { commissionPercent: '9.00' });
    expect(unknownSeller.status).toBe(404);
  });

  it('ends an agreement, and refuses to change one that is over', async () => {
    const rates = app.get(CommissionRates);
    const withdrawn = await endAgreement(nile.id, planned.id);
    expect(withdrawn.status).toBe(409);
    expect((withdrawn.body as ProblemBody).code).toBe('commission.period_closed');

    const ended = await endAgreement(nile.id, antibioticsAgreement.id);
    expect(ended.status, JSON.stringify(ended.body)).toBe(200);
    expect(closeTo((ended.body as PeriodBody).endsAt, Date.now())).toBe(true);
    expect((ended.body as PeriodBody).endedBy).toBe(admin.user.id);
    expect(await rates.rateFor(nile.id, antibiotics.id, afterPromo)).toMatchObject({
      percent: Percent.of('8.00'),
      source: { id: medicinesAgreement.id },
    });
    const again = await endAgreement(nile.id, antibioticsAgreement.id);
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('commission.period_closed');

    // The database itself guards the history, whoever writes.
    await expect(
      master("update commission.agreements set ends_at = now() - interval '1 day' where id = $1", [
        antibioticsAgreement.id,
      ]),
    ).rejects.toMatchObject({ constraint: 'agreements_history_check' });
    await expect(
      master('update commission.agreements set ends_at = null where id = $1', [
        antibioticsAgreement.id,
      ]),
    ).rejects.toMatchObject({ constraint: 'agreements_history_check' });

    expect((await endAgreement(nile.id, randomUUID())).status).toBe(404);
    const storeTerms = (await view(admin, store.id)).body as TermsBody;
    expect((await endAgreement(nile.id, storeTerms.agreements[0]?.id ?? '')).status).toBe(404);
  });

  it('adds and ends promo periods', async () => {
    const rates = app.get(CommissionRates);
    const inAMonth = new Date(Date.now() + 30 * DAY);
    const added = await addPromo(nile.id, {
      commissionPercent: '1.00',
      endsAt: inAMonth.toISOString(),
      reason: 'Spring campaign',
    });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    const spring = added.body as PeriodBody;
    expect(spring).toMatchObject({
      commissionPercent: '1.00',
      endsAt: inAMonth.toISOString(),
      reason: 'Spring campaign',
      createdBy: admin.user.id,
    });
    const terms = (await view(admin, nile.id)).body as TermsBody;
    expect(terms.promoPeriods.map((row) => row.id)).toEqual([spring.id, launchPromo.id]);
    expect(terms.promoPeriods[1]).toMatchObject({
      endsAt: spring.startsAt,
      endedBy: admin.user.id,
    });
    expect(await rates.rateFor(nile.id, null, new Date(Date.now() + MINUTE))).toEqual({
      percent: Percent.of('1.00'),
      source: { kind: 'promo', id: spring.id },
    });
    // The launch promo ended, so the agreement applies right after the spring one.
    expect(await rates.rateFor(nile.id, null, new Date(inAMonth.getTime() + MINUTE))).toMatchObject(
      { percent: Percent.of('6.00'), source: { id: current.id } },
    );

    const backwards = await addPromo(nile.id, { endsAt: new Date(Date.now() - DAY).toISOString() });
    expect(backwards.status).toBe(422);
    expect((backwards.body as ProblemBody).code).toBe('commission.end_before_start');

    const ended = await endPromo(nile.id, spring.id);
    expect(ended.status, JSON.stringify(ended.body)).toBe(200);
    expect(closeTo((ended.body as PeriodBody).endsAt, Date.now())).toBe(true);
    expect(await rates.rateFor(nile.id, null, new Date(Date.now() + MINUTE))).toMatchObject({
      source: { id: current.id },
    });
    expect((await endPromo(nile.id, spring.id)).status).toBe(409);
  });

  it('shows the terms to the team and to staff only', async () => {
    const own = await request(server())
      .get(`/v1/sellers/${nile.id}/commission`)
      .set(bearer(nileOwner));
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    expect((own.body as TermsBody).agreements.length).toBeGreaterThan(3);
    expect(
      (await request(server()).get(`/v1/sellers/${nile.id}/commission`).set(bearer(stranger)))
        .status,
    ).toBe(404);
    expect((await view(ops, nile.id)).status).toBe(200);
    expect((await view(nileOwner, nile.id)).status).toBe(403);
    expect((await setAgreement(nile.id, { commissionPercent: '3.00' }, ops)).status).toBe(403);
    expect((await view(admin, randomUUID())).status).toBe(404);
  });
});
