import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  refreshToken: string;
  user: { id: string; roles: string[] };
}

interface OrganizationBody {
  id: string;
  name: string;
  status: string;
  blockedReason: string | null;
  version: number;
}

interface StatusChangeBody {
  fromStatus: string;
  toStatus: string;
  reason: string | null;
  changedBy: string;
  at: string;
}

interface AdminOrganizationBody {
  id: string;
  name: string;
  status: string;
  blockedReason: string | null;
  version: number;
  documentCount: number;
  members: {
    userId: string;
    name: string | null;
    role: string;
    accountStatus: string | null;
  }[];
  addresses: { id: string; regionCode: string }[];
  verificationChanges: unknown[];
  statusChanges: StatusChangeBody[];
}

interface AdminOrganizationPage {
  organizations: { id: string; name: string; status: string; memberCount: number }[];
  nextCursor: string | null;
}

interface AdminUserBody {
  id: string;
  name: string | null;
  status: string;
  version: number;
  staffRole: string | null;
  lastSeenAt: string | null;
  statusChanges: StatusChangeBody[];
}

describe('buyer admin: organizations and accounts', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let owner: SessionBody;
  let member: SessionBody;
  let farmer: SessionBody;
  let ops: SessionBody;
  let admin: SessionBody;
  let clinic: OrganizationBody;
  let farm: OrganizationBody;
  let addressId: string;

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

  const signInRaw = (identifier: string) =>
    request(server()).post('/v1/auth/sign-in').send({ identifier, password });

  async function signIn(identifier: string): Promise<SessionBody> {
    const response = await signInRaw(identifier);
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

  const adminList = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/organizations${query}`).set(bearer(who));
  const adminGet = (who: SessionBody, organizationId = clinic.id) =>
    request(server()).get(`/v1/admin/organizations/${organizationId}`).set(bearer(who));
  const step = (
    who: SessionBody,
    action: 'block' | 'unblock',
    body: Record<string, unknown>,
    organizationId = clinic.id,
  ) =>
    request(server())
      .post(`/v1/admin/organizations/${organizationId}/${action}`)
      .set(bearer(who))
      .send(body);
  const userGet = (who: SessionBody, userId: string) =>
    request(server()).get(`/v1/admin/users/${userId}`).set(bearer(who));
  const userStep = (
    who: SessionBody,
    action: 'suspend' | 'reinstate',
    userId: string,
    body: Record<string, unknown>,
  ) => request(server()).post(`/v1/admin/users/${userId}/${action}`).set(bearer(who)).send(body);
  const checkout = (who: SessionBody) =>
    request(server())
      .post(`/v1/organizations/${clinic.id}/checkout`)
      .set(bearer(who))
      .set('Idempotency-Key', `checkout-${randomUUID()}`)
      .send({ addressId, payments: [] });
  const cartIssues = async (who: SessionBody): Promise<{ code: string; detail: string }[]> => {
    const response = await request(server())
      .get(`/v1/organizations/${clinic.id}/cart`)
      .set(bearer(who));
    expect(response.status).toBe(200);
    return (response.body as { issues: { code: string; detail: string }[] }).issues;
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
    owner = await signUp('owner@nile.eg');
    member = await signUp('member@nile.eg');
    farmer = await signUp('farmer@delta.eg');
    ops = await signUp('ops@store.eg', 'ops');
    admin = await signUp('admin@store.eg', 'admin');

    const created = await request(server())
      .post('/v1/organizations')
      .set(bearer(owner))
      .send({ name: 'Nile Vet Clinic', buyerType: 'clinic', taxNumber: '123-456-789' });
    expect(created.status).toBe(201);
    clinic = created.body as OrganizationBody;
    const invite = await request(server())
      .post(`/v1/organizations/${clinic.id}/invites`)
      .set(bearer(owner))
      .send({});
    expect(
      (
        await request(server())
          .post('/v1/invites/accept')
          .set(bearer(member))
          .send({ code: (invite.body as { code: string }).code })
      ).status,
    ).toBe(200);
    const address = await request(server())
      .post(`/v1/organizations/${clinic.id}/addresses`)
      .set(bearer(owner))
      .send({
        regionCode: 'EG-C',
        city: 'Cairo',
        addressLine: '12 Tahrir Street',
        contactName: 'Dr Mona',
        phone: '01012345678',
      });
    expect(address.status).toBe(201);
    addressId = (address.body as { id: string }).id;

    const farmCreated = await request(server())
      .post('/v1/organizations')
      .set(bearer(farmer))
      .send({ name: 'Delta Poultry Farm', buyerType: 'farm' });
    expect(farmCreated.status).toBe(201);
    farm = farmCreated.body as OrganizationBody;
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('lists organizations for staff, newest first, with filters', async () => {
    expect((await adminList(owner)).status).toBe(403);

    const all = await adminList(ops);
    expect(all.status).toBe(200);
    const page = all.body as AdminOrganizationPage;
    expect(page.organizations.map((row) => row.id)).toEqual([farm.id, clinic.id]);
    expect(page.organizations[1]).toMatchObject({
      name: 'Nile Vet Clinic',
      status: 'active',
      memberCount: 2,
    });
    expect(page.nextCursor).toBeNull();

    const ids = async (query: string): Promise<string[]> =>
      ((await adminList(ops, query)).body as AdminOrganizationPage).organizations.map(
        (row) => row.id,
      );
    expect(await ids('?q=nile')).toEqual([clinic.id]);
    expect(await ids('?q=123-456-789')).toEqual([clinic.id]);
    expect(await ids('?buyerType=farm')).toEqual([farm.id]);
    expect(await ids('?status=blocked')).toEqual([]);
    expect(await ids('?q=100%25')).toEqual([]);

    const first = (await adminList(ops, '?limit=1')).body as AdminOrganizationPage;
    expect(first.organizations.map((row) => row.id)).toEqual([farm.id]);
    expect(first.nextCursor).toBe(farm.id);
    expect(await ids(`?limit=1&cursor=${farm.id}`)).toEqual([clinic.id]);
  });

  it('shows staff an organization with its members, addresses and history', async () => {
    const response = await adminGet(ops);
    expect(response.status).toBe(200);
    const body = response.body as AdminOrganizationBody;
    expect(body).toMatchObject({
      id: clinic.id,
      status: 'active',
      blockedReason: null,
      version: clinic.version + 1, // the member joined
      documentCount: 0,
      verificationChanges: [],
      statusChanges: [],
    });
    expect(body.members).toEqual([
      expect.objectContaining({ userId: owner.user.id, role: 'owner', accountStatus: 'active' }),
      expect.objectContaining({ userId: member.user.id, role: 'member', accountStatus: 'active' }),
    ]);
    expect(body.addresses).toEqual([
      expect.objectContaining({ id: addressId, regionCode: 'EG-C' }),
    ]);
    expect(JSON.stringify(body)).not.toContain('owner@nile.eg');

    expect((await adminGet(ops, randomUUID())).status).toBe(404);
    expect((await adminGet(member)).status).toBe(403);
  });

  it('blocks an organization from checking out and asking for quotes', async () => {
    const current = (await adminGet(ops)).body as AdminOrganizationBody;
    const reason = 'Three cash orders refused at the door';
    expect((await step(ops, 'block', { version: current.version, reason })).status).toBe(403);
    expect((await step(admin, 'block', { version: current.version })).status).toBe(422);
    const stale = await step(admin, 'block', { version: current.version - 1, reason });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'common.version_conflict' });

    const blocked = await step(admin, 'block', { version: current.version, reason });
    expect(blocked.status).toBe(200);
    const body = blocked.body as AdminOrganizationBody;
    expect(body).toMatchObject({
      status: 'blocked',
      blockedReason: reason,
      version: current.version + 1,
    });
    expect(body.statusChanges).toEqual([
      {
        fromStatus: 'active',
        toStatus: 'blocked',
        reason,
        changedBy: admin.user.id,
        at: expect.any(String) as string,
      },
    ]);
    const again = await step(admin, 'block', { version: body.version, reason });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({
      code: 'organizations.invalid_status_transition',
      detail: 'المنشأة محظورة. أعد تحميلها لترى ما يمكن فعله.', // Arabic unless asked otherwise
    });

    // The members read the reason; ordering is refused, reading is not.
    const seen = await request(server()).get(`/v1/organizations/${clinic.id}`).set(bearer(member));
    expect(seen.body).toMatchObject({ status: 'blocked', blockedReason: reason });
    expect(await cartIssues(member)).toEqual([
      expect.objectContaining({ code: 'organizations.organization_blocked' }),
    ]);
    const refused = await checkout(owner);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ code: 'organizations.organization_blocked' });
    expect(
      (await request(server()).get(`/v1/organizations/${clinic.id}/orders`).set(bearer(member)))
        .status,
    ).toBe(200);

    expect(
      (
        await request(server())
          .put('/v1/admin/features/quotes')
          .set(bearer(admin))
          .send({ enabled: true })
      ).status,
    ).toBe(200);
    const asked = await request(server())
      .post(`/v1/organizations/${clinic.id}/quote-requests`)
      .set(bearer(owner))
      .send({
        addressId,
        items: [{ productId: randomUUID(), quantity: 10 }],
        sellerIds: [randomUUID()],
      });
    expect(asked.status).toBe(403);
    expect(asked.body).toMatchObject({ code: 'organizations.organization_blocked' });

    expect(
      ((await adminList(ops, '?status=blocked')).body as AdminOrganizationPage).organizations.map(
        (row) => row.id,
      ),
    ).toEqual([clinic.id]);

    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      `select event_type, payload from organizations.outbox_events
        where aggregate_id = $1 and sequence_number = $2 order by event_type`,
      [clinic.id, body.version],
    );
    expect(events).toEqual([
      {
        event_type: 'organizations.AuditRecorded',
        payload: {
          action: 'organization.blocked',
          entityType: 'organizations.organization',
          entityId: clinic.id,
          changedFields: ['status'],
          before: { status: 'active' },
          after: { status: 'blocked' },
        },
      },
      {
        event_type: 'organizations.OrganizationBlocked',
        payload: { organizationId: clinic.id, buyerType: 'clinic' },
      },
    ]);
  });

  it('unblocks it, and the organization may buy again', async () => {
    const current = (await adminGet(ops)).body as AdminOrganizationBody;
    const unblocked = await step(admin, 'unblock', { version: current.version });
    expect(unblocked.status).toBe(200);
    const body = unblocked.body as AdminOrganizationBody;
    expect(body).toMatchObject({ status: 'active', blockedReason: null });
    expect(body.statusChanges.map((change) => [change.toStatus, change.reason])).toEqual([
      ['blocked', 'Three cash orders refused at the door'],
      ['active', null],
    ]);
    const again = await step(admin, 'unblock', { version: body.version });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'organizations.invalid_status_transition' });

    expect(await cartIssues(member)).toEqual([]);
    const empty = await checkout(owner);
    expect(empty.status).toBe(409);
    expect(empty.body).toMatchObject({ code: 'checkout.cart_empty' });
    const seen = await request(server()).get(`/v1/organizations/${clinic.id}`).set(bearer(member));
    expect(seen.body).toMatchObject({ status: 'active', blockedReason: null });
  });

  it('suspends an account: signed out and refused at sign-in until reinstated', async () => {
    expect((await userGet(owner, member.user.id)).status).toBe(403);
    const read = await userGet(ops, member.user.id);
    expect(read.status).toBe(200);
    const account = read.body as AdminUserBody;
    expect(account).toMatchObject({
      id: member.user.id,
      status: 'active',
      staffRole: null,
      statusChanges: [],
    });
    expect(account.lastSeenAt).not.toBeNull();
    expect(JSON.stringify(account)).not.toContain('member@nile.eg');
    expect(((await userGet(ops, admin.user.id)).body as AdminUserBody).staffRole).toBe('admin');
    expect((await userGet(ops, randomUUID())).status).toBe(404);

    const reason = 'Placed orders with a stolen clinic licence';
    expect(
      (await userStep(ops, 'suspend', member.user.id, { version: account.version, reason })).status,
    ).toBe(403);
    const self = await userStep(admin, 'suspend', admin.user.id, { version: 1, reason });
    expect(self.status).toBe(409);
    expect(self.body).toMatchObject({ code: 'identity.cannot_suspend_self' });
    const stale = await userStep(admin, 'suspend', member.user.id, {
      version: account.version + 5,
      reason,
    });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'common.version_conflict' });

    const suspended = await userStep(admin, 'suspend', member.user.id, {
      version: account.version,
      reason,
    });
    expect(suspended.status).toBe(200);
    const body = suspended.body as AdminUserBody;
    expect(body).toMatchObject({ status: 'suspended', version: account.version + 1 });
    expect(body.statusChanges).toEqual([
      {
        fromStatus: 'active',
        toStatus: 'suspended',
        reason,
        changedBy: admin.user.id,
        at: expect.any(String) as string,
      },
    ]);
    const twice = await userStep(admin, 'suspend', member.user.id, {
      version: body.version,
      reason,
    });
    expect(twice.status).toBe(409);
    expect(twice.body).toMatchObject({ code: 'identity.invalid_status_transition' });

    // Every session is signed out, and the person cannot come back in.
    const refreshed = await request(server())
      .post('/v1/auth/refresh')
      .send({ refreshToken: member.refreshToken });
    expect(refreshed.status).toBe(401);
    expect(refreshed.body).toMatchObject({ code: 'identity.session_expired' });
    const refusedSignIn = await signInRaw('member@nile.eg');
    expect(refusedSignIn.status).toBe(403);
    expect(refusedSignIn.body).toMatchObject({ code: 'identity.account_suspended' });
    const sessions = await master<{ revoked_reason: string | null }>(
      'select revoked_reason from identity.sessions where user_id = $1',
      [member.user.id],
    );
    expect(sessions.length).toBeGreaterThan(0);
    expect(new Set(sessions.map((session) => session.revoked_reason))).toEqual(new Set(['staff']));

    const organization = (await adminGet(ops)).body as AdminOrganizationBody;
    expect(organization.members.find((one) => one.userId === member.user.id)?.accountStatus).toBe(
      'suspended',
    );

    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      `select event_type, payload from identity.outbox_events
        where aggregate_id = $1 and sequence_number = $2 order by event_type`,
      [member.user.id, body.version],
    );
    expect(events).toEqual([
      {
        event_type: 'identity.AuditRecorded',
        payload: {
          action: 'user.suspended',
          entityType: 'identity.user',
          entityId: member.user.id,
          changedFields: ['status'],
          before: { status: 'active' },
          after: { status: 'suspended' },
        },
      },
      { event_type: 'identity.UserSuspended', payload: { userId: member.user.id } },
    ]);

    const reinstated = await userStep(admin, 'reinstate', member.user.id, {
      version: body.version,
    });
    expect(reinstated.status).toBe(200);
    expect(reinstated.body).toMatchObject({ status: 'active', version: body.version + 1 });
    expect(
      (reinstated.body as AdminUserBody).statusChanges.map((change) => change.toStatus),
    ).toEqual(['suspended', 'active']);
    const back = await userStep(admin, 'reinstate', member.user.id, {
      version: body.version + 1,
    });
    expect(back.status).toBe(409);
    expect(back.body).toMatchObject({ code: 'identity.invalid_status_transition' });
    expect((await signInRaw('member@nile.eg')).status).toBe(200);
  });
});
