import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface ZoneBody {
  regionCode: string;
  mode: string;
  fee: string;
}

interface SellerBody {
  id: string;
  name: string;
  legalName: string;
  taxNumber: string;
  vatRegisteredFrom: string | null;
  regionCode: string;
  about: string | null;
  aboutLanguage: string | null;
  minOrderValue: string;
  score: number;
  status: string;
  isPlatform: boolean;
  deliveryZones: ZoneBody[];
  role: string | null;
  version: number;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
}

interface StatusChangeBody {
  fromStatus: string;
  toStatus: string;
  source: string;
  reason: string | null;
  at: string;
}

const application = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123-456-789',
  vatRegisteredFrom: '2024-01-01',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
  about: 'موزع مستلزمات بيطرية في القاهرة الكبرى',
  minOrderValue: '500',
};

describe('sellers: applying, delivery zones and the staff commands', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let owner: SessionBody;
  let stranger: SessionBody;
  let ops: SessionBody;
  let admin: SessionBody;
  let seller: SellerBody;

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
    return signIn(identifier); // roles ride in the token
  }

  const apply = (who: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/sellers').set(bearer(who)).send(body);
  const command = (who: SessionBody, id: string, name: string, body: Record<string, unknown>) =>
    request(server()).post(`/v1/admin/sellers/${id}/${name}`).set(bearer(who)).send(body);
  const adminGet = (id: string) =>
    request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(ops));

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    owner = await signUp('owner@nilevet.eg');
    stranger = await signUp('stranger@example.eg');
    ops = await signUp('ops@store.eg', 'ops');
    admin = await signUp('admin@store.eg', 'admin');
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('a person applies and becomes the owner of a pending seller', async () => {
    const created = await apply(owner, application);
    expect(created.status).toBe(201);
    seller = created.body as SellerBody;
    expect(seller).toMatchObject({
      name: 'Nile Vet Supplies',
      taxNumber: '123456789',
      vatRegisteredFrom: '2024-01-01',
      regionCode: 'EG-C',
      aboutLanguage: 'ar',
      minOrderValue: '500.00',
      score: 50,
      status: 'pending',
      isPlatform: false,
      deliveryZones: [],
      role: 'owner',
      version: 1,
    });

    const mine = await request(server()).get('/v1/sellers').set(bearer(owner));
    expect(mine.status).toBe(200);
    expect((mine.body as { sellers: SellerBody[] }).sellers.map((s) => s.id)).toEqual([seller.id]);

    const own = await request(server()).get(`/v1/sellers/${seller.id}`).set(bearer(owner));
    expect(own.status).toBe(200);
    expect((own.body as SellerBody).role).toBe('owner');

    // A seller the caller is not on the team of does not exist for them.
    expect(
      (await request(server()).get(`/v1/sellers/${seller.id}`).set(bearer(stranger))).status,
    ).toBe(404);
    expect(
      (
        await request(server())
          .patch(`/v1/sellers/${seller.id}`)
          .set(bearer(stranger))
          .send({ name: 'Mine now', version: 1 })
      ).status,
    ).toBe(404);
  });

  it('refuses a bad tax number, an unknown governorate and a bad amount', async () => {
    const badTax = await apply(stranger, { ...application, taxNumber: '12345678a' });
    expect(badTax.status).toBe(422);
    expect((badTax.body as ProblemBody).code).toBe('sellers.invalid_tax_number');

    const badRegion = await apply(stranger, { ...application, regionCode: 'EG-ZZZ' });
    expect(badRegion.status).toBe(422);
    expect((badRegion.body as ProblemBody).code).toBe('sellers.unknown_region');

    const negative = await apply(stranger, { ...application, minOrderValue: '-20' });
    expect(negative.status).toBe(422);
    expect(negative.body as ProblemBody).toMatchObject({
      code: 'sellers.invalid_amount',
      params: { field: 'minOrderValue' },
    });

    const tooPrecise = await apply(stranger, { ...application, minOrderValue: '10.123' });
    expect(tooPrecise.status).toBe(422);
    expect((tooPrecise.body as ProblemBody).code).toBe('sellers.invalid_amount');

    expect((await request(server()).get('/v1/sellers').set(bearer(stranger))).body).toEqual({
      sellers: [],
    });
  });

  it('owners set the delivery zones as one list', async () => {
    const zones = (body: Record<string, unknown>) =>
      request(server())
        .put(`/v1/sellers/${seller.id}/delivery-zones`)
        .set(bearer(owner))
        .send(body);

    const duplicate = await zones({
      zones: [
        { regionCode: 'EG-C', mode: 'self' },
        { regionCode: 'EG-C', mode: 'courier', fee: '30' },
      ],
      version: seller.version,
    });
    expect(duplicate.status).toBe(422);
    expect(duplicate.body as ProblemBody).toMatchObject({
      code: 'sellers.duplicate_delivery_zone',
      params: { regionCode: 'EG-C' },
    });

    const unknown = await zones({
      zones: [{ regionCode: 'EG-ZZZ', mode: 'courier', fee: '30' }],
      version: seller.version,
    });
    expect(unknown.status).toBe(422);
    expect((unknown.body as ProblemBody).code).toBe('sellers.unknown_region');

    const badFee = await zones({
      zones: [{ regionCode: 'EG-C', mode: 'courier', fee: '30.005' }],
      version: seller.version,
    });
    expect(badFee.status).toBe(422);
    expect(badFee.body as ProblemBody).toMatchObject({
      code: 'sellers.invalid_amount',
      params: { field: 'fee' },
    });

    const set = await zones({
      zones: [
        { regionCode: 'EG-C', mode: 'self' },
        { regionCode: 'EG-ALX', mode: 'courier', fee: '45' },
      ],
      version: seller.version,
    });
    expect(set.status).toBe(200);
    seller = set.body as SellerBody;
    expect(seller.version).toBe(2);
    expect(seller.deliveryZones).toEqual([
      { regionCode: 'EG-ALX', mode: 'courier', fee: '45.00' },
      { regionCode: 'EG-C', mode: 'self', fee: '0.00' },
    ]);

    // A stale version loses.
    const stale = await zones({ zones: [{ regionCode: 'EG-C', mode: 'self' }], version: 1 });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');

    // Staff see the same zones.
    const staffView = await adminGet(seller.id);
    expect(staffView.status).toBe(200);
    expect((staffView.body as SellerBody).deliveryZones).toHaveLength(2);
    expect((staffView.body as SellerBody).role).toBeNull();
  });

  it('owners change the profile with the version they read', async () => {
    const stale = await request(server())
      .patch(`/v1/sellers/${seller.id}`)
      .set(bearer(owner))
      .send({ name: 'Nile Vet', version: 1 });
    expect(stale.status).toBe(409);

    const updated = await request(server())
      .patch(`/v1/sellers/${seller.id}`)
      .set(bearer(owner))
      .send({
        name: 'Nile Vet',
        about: 'Veterinary distributor serving Greater Cairo',
        vatRegisteredFrom: null,
        taxNumber: '987 654 321',
        version: seller.version,
      });
    expect(updated.status).toBe(200);
    seller = updated.body as SellerBody;
    expect(seller).toMatchObject({
      name: 'Nile Vet',
      about: 'Veterinary distributor serving Greater Cairo',
      aboutLanguage: 'en',
      vatRegisteredFrom: null,
      taxNumber: '987654321',
      version: 3,
    });
    expect(seller.deliveryZones).toHaveLength(2);
  });

  it('staff approve, suspend with a reason, reinstate and close', async () => {
    const pending = await request(server())
      .get('/v1/admin/sellers?status=pending')
      .set(bearer(ops));
    expect(pending.status).toBe(200);
    expect((pending.body as { sellers: SellerBody[] }).sellers.map((s) => s.id)).toEqual([
      seller.id,
    ]);

    // Ops read; admins decide.
    expect((await command(ops, seller.id, 'approve', { version: seller.version })).status).toBe(
      403,
    );
    expect((await command(owner, seller.id, 'approve', { version: seller.version })).status).toBe(
      403,
    );

    const approved = await command(admin, seller.id, 'approve', { version: seller.version });
    expect(approved.status).toBe(200);
    seller = approved.body as SellerBody;
    expect(seller.status).toBe('active');
    expect(seller.version).toBe(4);

    const again = await command(admin, seller.id, 'approve', { version: seller.version });
    expect(again.status).toBe(409);
    expect(again.body as ProblemBody).toMatchObject({
      code: 'sellers.invalid_status_change',
      params: { command: 'approve', status: 'active' },
    });

    const noReason = await command(admin, seller.id, 'suspend', { version: seller.version });
    expect(noReason.status).toBe(422);
    expect((noReason.body as ProblemBody).code).toBe('sellers.suspension_needs_reason');

    const stale = await command(admin, seller.id, 'suspend', { version: 1, reason: 'Unpaid' });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');

    const suspended = await command(admin, seller.id, 'suspend', {
      version: seller.version,
      reason: 'Two statements unpaid after the grace period',
    });
    expect(suspended.status).toBe(200);
    seller = suspended.body as SellerBody;
    expect(seller.status).toBe('suspended');

    // The seller reads the reason in its history.
    const history = await request(server())
      .get(`/v1/sellers/${seller.id}/status-changes`)
      .set(bearer(owner));
    expect(history.status).toBe(200);
    expect((history.body as { changes: StatusChangeBody[] }).changes).toMatchObject([
      { fromStatus: 'pending', toStatus: 'active', source: 'staff', reason: null },
      {
        fromStatus: 'active',
        toStatus: 'suspended',
        source: 'staff',
        reason: 'Two statements unpaid after the grace period',
      },
    ]);

    const reinstated = await command(admin, seller.id, 'reinstate', { version: seller.version });
    expect(reinstated.status).toBe(200);
    seller = reinstated.body as SellerBody;
    expect(seller.status).toBe('active');

    const closed = await command(admin, seller.id, 'close', {
      version: seller.version,
      reason: 'Business wound up',
    });
    expect(closed.status).toBe(200);
    seller = closed.body as SellerBody;
    expect(seller.status).toBe('closed');

    for (const name of ['approve', 'reinstate', 'close']) {
      const refused = await command(admin, seller.id, name, { version: seller.version });
      expect(refused.status).toBe(409);
      expect((refused.body as ProblemBody).code).toBe('sellers.invalid_status_change');
    }

    const edit = await request(server())
      .patch(`/v1/sellers/${seller.id}`)
      .set(bearer(owner))
      .send({ name: 'Back', version: seller.version });
    expect(edit.status).toBe(409);
    expect((edit.body as ProblemBody).code).toBe('sellers.seller_closed');

    const staffHistory = await request(server())
      .get(`/v1/admin/sellers/${seller.id}/status-changes`)
      .set(bearer(ops));
    expect((staffHistory.body as { changes: StatusChangeBody[] }).changes).toHaveLength(4);
  });

  it('publishes the whole state with every seller event and keeps the registration out of it', async () => {
    const events = await master<{
      event_type: string;
      sequence_number: string;
      payload: Record<string, unknown>;
    }>(
      "select event_type, sequence_number, payload from sellers.outbox_events where aggregate_id = $1 and aggregate_type = 'seller' order by sequence_number",
      [seller.id],
    );
    expect(events.map((event) => event.event_type)).toEqual([
      'sellers.SellerUpdated', // applied
      'sellers.SellerUpdated', // zones
      'sellers.SellerUpdated', // profile
      'sellers.SellerApproved',
      'sellers.SellerSuspended',
      'sellers.SellerReinstated',
      'sellers.SellerClosed',
    ]);
    expect(events.map((event) => Number(event.sequence_number))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const closedEvent = events.at(-1)?.payload;
    expect(closedEvent).toEqual({
      sellerId: seller.id,
      name: 'Nile Vet',
      status: 'closed',
      isPlatform: false,
      score: 50,
      regionCode: 'EG-C',
      minOrderValue: '500.00',
      deliveryZones: [
        { regionCode: 'EG-ALX', mode: 'courier', fee: '45.00' },
        { regionCode: 'EG-C', mode: 'self', fee: '0.00' },
      ],
    });
    for (const event of events) {
      const text = JSON.stringify(event.payload);
      expect(text).not.toContain('987654321');
      expect(text).not.toContain('123456789');
      expect(text).not.toContain('Nile Street');
      expect(text).not.toContain('Veterinary Supplies LLC');
    }

    const audits = await master<{ payload: Record<string, unknown> }>(
      "select payload from sellers.outbox_events where aggregate_id = $1 and event_type = 'sellers.AuditRecorded' order by sequence_number",
      [seller.id],
    );
    expect(audits.map((audit) => audit.payload.action)).toEqual([
      'seller.created',
      'seller.delivery_zones_replaced',
      'seller.updated',
      'seller.approved',
      'seller.suspended',
      'seller.reinstated',
      'seller.closed',
    ]);
    const profileChange = audits[2]?.payload as {
      changedFields: string[];
      before: Record<string, unknown>;
      after: Record<string, unknown>;
    };
    expect(profileChange.changedFields.sort()).toEqual(
      ['about', 'name', 'taxNumber', 'vatRegisteredFrom'].sort(),
    );
    expect(profileChange.after.name).toBe('Nile Vet');
    expect(profileChange.after.taxNumber).toMatch(/^[0-9a-f]{12}$/);
    expect(profileChange.before.taxNumber).not.toBe(profileChange.after.taxNumber);
    expect(JSON.stringify(audits)).not.toContain('987654321');
  });

  it('admins create the platform store once, score sellers and invite the first owner', async () => {
    const create = (body: Record<string, unknown>) =>
      request(server()).post('/v1/admin/sellers').set(bearer(admin)).send(body);
    expect(
      (await request(server()).post('/v1/admin/sellers').set(bearer(ops)).send(application)).status,
    ).toBe(403);

    const platform = await create({
      ...application,
      name: 'Grepti Store',
      legalName: 'Grepti LLC',
      taxNumber: '111222333',
      about: null,
      isPlatform: true,
    });
    expect(platform.status).toBe(201);
    let store = platform.body as SellerBody;
    expect(store).toMatchObject({ isPlatform: true, status: 'pending', role: null, about: null });

    const second = await create({ ...application, name: 'Another store', isPlatform: true });
    expect(second.status).toBe(409);
    expect((second.body as ProblemBody).code).toBe('sellers.platform_seller_exists');

    // Nobody is on its team yet; staff invite the person who will run it.
    const invite = await request(server())
      .post(`/v1/admin/sellers/${store.id}/invites`)
      .set(bearer(admin))
      .send({ role: 'owner' });
    expect(invite.status).toBe(201);
    const joined = await request(server())
      .post('/v1/seller-invites/accept')
      .set(bearer(stranger))
      .send({ code: (invite.body as { code: string }).code });
    expect(joined.status).toBe(200);
    expect((joined.body as SellerBody).role).toBe('owner');
    const team = await request(server())
      .get(`/v1/admin/sellers/${store.id}/members`)
      .set(bearer(ops));
    expect(team.status).toBe(200);
    expect((team.body as { members: { userId: string; role: string }[] }).members).toMatchObject([
      { userId: stranger.user.id, role: 'owner' },
    ]);

    const score = (body: Record<string, unknown>) =>
      request(server()).put(`/v1/admin/sellers/${store.id}/score`).set(bearer(admin)).send(body);
    expect((await score({ score: 101, version: 2 })).status).toBe(422);
    const scored = await score({ score: 80, version: 2 });
    expect(scored.status).toBe(200);
    store = scored.body as SellerBody;
    expect(store.score).toBe(80);
    expect(store.version).toBe(3);

    const approved = await command(admin, store.id, 'approve', { version: store.version });
    expect(approved.status).toBe(200);
    expect((approved.body as SellerBody).status).toBe('active');

    // Staff set the zones of a seller whose team is not on the platform yet (the first supplier).
    const zones = (who: SessionBody, body: Record<string, unknown>) =>
      request(server())
        .put(`/v1/admin/sellers/${store.id}/delivery-zones`)
        .set(bearer(who))
        .send(body);
    expect((await zones(ops, { zones: [], version: 4 })).status).toBe(403);
    const zoned = await zones(admin, {
      zones: [
        { regionCode: 'EG-GZ', mode: 'courier', fee: '25' },
        { regionCode: 'EG-C', mode: 'self' },
      ],
      version: (approved.body as SellerBody).version,
    });
    expect(zoned.status).toBe(200);
    expect((zoned.body as SellerBody).deliveryZones).toEqual([
      { regionCode: 'EG-C', mode: 'self', fee: '0.00' },
      { regionCode: 'EG-GZ', mode: 'courier', fee: '25.00' },
    ]);

    const scoreEvents = await master<{ event_type: string; payload: { score: number } }>(
      "select event_type, payload from sellers.outbox_events where aggregate_id = $1 and aggregate_type = 'seller' order by sequence_number",
      [store.id],
    );
    expect(scoreEvents.map((event) => [event.event_type, event.payload.score])).toEqual([
      ['sellers.SellerUpdated', 50],
      ['sellers.MemberJoined', undefined],
      ['sellers.SellerUpdated', 80],
      ['sellers.SellerApproved', 80],
      ['sellers.SellerUpdated', 80],
    ]);
  });

  it('staff list sellers, filter by name and page with a cursor', async () => {
    const list = (query: string) =>
      request(server()).get(`/v1/admin/sellers${query}`).set(bearer(ops));
    const all = await list('');
    expect(all.status).toBe(200);
    const page = all.body as { sellers: SellerBody[]; nextCursor: string | null };
    // Newest first by id: uuidv7 orders by time in PostgreSQL 18; the local stand-in is random, so only the set is checked.
    expect(page.sellers.map((s) => s.name).sort()).toEqual(['Grepti Store', 'Nile Vet']);
    expect(page.nextCursor).toBeNull();

    const first = await list('?limit=1');
    const firstPage = first.body as { sellers: SellerBody[]; nextCursor: string | null };
    expect(firstPage.sellers).toHaveLength(1);
    expect(firstPage.nextCursor).toBe(firstPage.sellers[0]?.id);
    const next = await list(`?limit=1&cursor=${firstPage.nextCursor ?? ''}`);
    const nextPage = next.body as { sellers: SellerBody[]; nextCursor: string | null };
    expect(nextPage.sellers).toHaveLength(1);
    expect(nextPage.nextCursor).toBeNull();
    expect([...firstPage.sellers, ...nextPage.sellers].map((s) => s.name).sort()).toEqual([
      'Grepti Store',
      'Nile Vet',
    ]);

    const byName = await list('?q=nile%20veterinary');
    expect((byName.body as { sellers: SellerBody[] }).sellers.map((s) => s.name)).toEqual([
      'Nile Vet',
    ]);
    const active = await list('?status=active');
    expect((active.body as { sellers: SellerBody[] }).sellers.map((s) => s.name)).toEqual([
      'Grepti Store',
    ]);
    expect((await list('?limit=0')).status).toBe(422);
    expect((await request(server()).get('/v1/admin/sellers').set(bearer(owner))).status).toBe(403);
  });
});
