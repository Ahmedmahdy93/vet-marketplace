import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Job } from 'bullmq';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import {
  deliveryJobId,
  type DomainEvent,
  EventConsumers,
  SubscriptionRegistry,
} from '../../src/shared/events/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SettingsBody {
  defaultCommissionPercent: string;
  promoMonths: number;
  claimWindowDays: number;
  settlementGraceDays: number;
  version: number;
  updatedBy: string | null;
}

interface OutboxRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  actor: { userId: string } | null;
  request_context: DomainEvent['requestContext'];
  occurred_at: Date;
}

interface AuditEntryBody {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  changedFields: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  requestId: string | null;
  occurredAt: string;
}

interface AuditLogBody {
  entries: AuditEntryBody[];
  nextCursor: string | null;
}

describe('platform: settings and the audit log', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let buyer: SessionBody;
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

  const settings = (who: SessionBody) =>
    request(server()).get('/v1/admin/settings').set(bearer(who));
  const update = (who: SessionBody, body: Record<string, unknown>) =>
    request(server()).put('/v1/admin/settings').set(bearer(who)).send(body);
  const auditLog = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/audit-log${query}`).set(bearer(who));

  /** Stands in for the relay and the worker: hands every undelivered audit event to the consumer. */
  async function deliverAuditEvents(): Promise<DomainEvent[]> {
    const rows = await master<OutboxRow>(
      "select * from platform.outbox_events where event_type = 'platform.AuditRecorded' and published_at is null order by id",
    );
    const consumers = app.get(EventConsumers);
    const events: DomainEvent[] = [];
    for (const row of rows) {
      const event: DomainEvent = {
        id: row.id,
        type: row.event_type,
        schemaVersion: row.schema_version,
        aggregateType: row.aggregate_type,
        aggregateId: row.aggregate_id,
        sequenceNumber: Number(row.sequence_number),
        payload: row.payload,
        actor: row.actor,
        requestContext: row.request_context,
        occurredAt: row.occurred_at.toISOString(),
      };
      await consumers.process('platform', {
        id: deliveryJobId(row.id, 'platform'),
        data: event,
      } as unknown as Job);
      await master('update platform.outbox_events set published_at = now() where id = $1', [
        row.id,
      ]);
      events.push(event);
    }
    return events;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    buyer = await signUp('buyer@settings-test.eg');
    ops = await signUp('ops@settings-test.eg', 'ops');
    admin = await signUp('admin@settings-test.eg', 'admin');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('shows ops the launch values and refuses buyers', async () => {
    const response = await settings(ops);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      defaultCommissionPercent: '5.00',
      promoMonths: 3,
      claimWindowDays: 7,
      settlementGraceDays: 7,
      version: 1,
      updatedBy: null,
    });
    expect((await settings(buyer)).status).toBe(403);
    expect((await update(ops, { version: 1, promoMonths: 0 })).status).toBe(403);
  });

  it('lets an admin change settings with the version read, and refuses a stale version', async () => {
    const changed = await update(admin, {
      version: 1,
      defaultCommissionPercent: '4.5',
      promoMonths: 0,
    });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({
      defaultCommissionPercent: '4.50',
      promoMonths: 0,
      claimWindowDays: 7,
      settlementGraceDays: 7,
      version: 2,
      updatedBy: admin.user.id,
    });

    const stale = await update(admin, { version: 1, claimWindowDays: 14 });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'common.version_conflict' });

    const same = await update(admin, { version: 2, promoMonths: 0 });
    expect(same.status).toBe(200);
    expect((same.body as SettingsBody).version).toBe(2);

    expect((await update(admin, { version: 2, defaultCommissionPercent: '150' })).status).toBe(422);
    expect((await update(admin, { version: 2, defaultCommissionPercent: 4.5 })).status).toBe(422);
    expect((await update(admin, { version: 2, claimWindowDays: 0 })).status).toBe(422);
    expect((await update(admin, { version: 2, currency: 'EGP' })).status).toBe(422);
  });

  it('keeps every change in the audit log once, with who changed what', async () => {
    expect(app.get(SubscriptionRegistry).consumersOf('organizations.AuditRecorded')).toContain(
      'platform',
    );

    const delivered = await deliverAuditEvents();
    expect(delivered).toHaveLength(1);
    const [event] = delivered;
    if (event === undefined) throw new Error('no audit event');
    expect(event.actor).toEqual({ userId: admin.user.id });
    expect(event.payload).toEqual({
      action: 'settings.updated',
      entityType: 'platform.settings',
      entityId: '1',
      changedFields: ['defaultCommissionPercent', 'promoMonths'],
      before: { defaultCommissionPercent: '5.00', promoMonths: 3 },
      after: { defaultCommissionPercent: '4.50', promoMonths: 0 },
    });

    // A second delivery of the same event changes nothing.
    await app.get(EventConsumers).process('platform', {
      id: `${deliveryJobId(event.id, 'platform')}-again`,
      data: event,
    } as unknown as Job);

    const log = await auditLog(ops);
    expect(log.status).toBe(200);
    const body = log.body as AuditLogBody;
    expect(body.nextCursor).toBeNull();
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({
      id: event.id,
      actorId: admin.user.id,
      action: 'settings.updated',
      entityType: 'platform.settings',
      entityId: '1',
      changedFields: ['defaultCommissionPercent', 'promoMonths'],
      before: { defaultCommissionPercent: '5.00', promoMonths: 3 },
      after: { defaultCommissionPercent: '4.50', promoMonths: 0 },
      occurredAt: event.occurredAt,
    });
    expect(body.entries[0]?.requestId).toEqual(expect.any(String));
    expect((await auditLog(buyer)).status).toBe(403);
  });

  it('audits feature flips too, and filters and pages the log', async () => {
    const flipped = await request(server())
      .put('/v1/admin/features/sms_otp')
      .set(bearer(admin))
      .send({ enabled: true });
    expect(flipped.status).toBe(200);
    expect(await deliverAuditEvents()).toHaveLength(1);

    const bySwitch = (await auditLog(ops, '?entityType=platform.feature_switch&entityId=sms_otp'))
      .body as AuditLogBody;
    expect(bySwitch.entries).toHaveLength(1);
    expect(bySwitch.entries[0]).toMatchObject({
      action: 'feature_switch.toggled',
      entityType: 'platform.feature_switch',
      entityId: 'sms_otp',
      changedFields: ['enabled'],
      before: { enabled: false },
      after: { enabled: true },
      actorId: admin.user.id,
    });

    const byActor = (await auditLog(ops, `?actorId=${admin.user.id}`)).body as AuditLogBody;
    expect(byActor.entries.map((entry) => entry.action)).toEqual([
      'feature_switch.toggled',
      'settings.updated',
    ]);
    expect((await auditLog(ops, `?actorId=${buyer.user.id}`)).body).toEqual({
      entries: [],
      nextCursor: null,
    });

    const firstPage = (await auditLog(ops, '?limit=1')).body as AuditLogBody;
    expect(firstPage.entries.map((entry) => entry.action)).toEqual(['feature_switch.toggled']);
    expect(firstPage.nextCursor).toBe(firstPage.entries[0]?.id);
    const secondPage = (await auditLog(ops, `?limit=1&before=${firstPage.nextCursor ?? ''}`))
      .body as AuditLogBody;
    expect(secondPage.entries.map((entry) => entry.action)).toEqual(['settings.updated']);
    expect(secondPage.nextCursor).toBeNull();

    expect((await auditLog(ops, '?limit=0')).status).toBe(422);
    expect((await auditLog(ops, '?entityType=platform')).status).toBe(422);
    expect((await auditLog(ops, '?lang=en&limit=5')).status).toBe(200);
  });

  it('pairs entries with display names from Identity, never contact data', async () => {
    expect(
      (await request(server()).patch('/v1/me').set(bearer(admin)).send({ name: 'Mona Adel' }))
        .status,
    ).toBe(200);
    const found = await request(server())
      .get(`/v1/admin/users?ids=${admin.user.id},${buyer.user.id},${admin.user.id}`)
      .set(bearer(ops));
    expect(found.status).toBe(200);
    const users = (found.body as { users: { id: string; name: string | null }[] }).users;
    expect(users).toHaveLength(2);
    expect(users).toEqual(
      expect.arrayContaining([
        { id: admin.user.id, name: 'Mona Adel' },
        { id: buyer.user.id, name: null },
      ]),
    );
    expect(
      (await request(server()).get(`/v1/admin/users?ids=${admin.user.id}`).set(bearer(buyer)))
        .status,
    ).toBe(403);
    expect((await request(server()).get('/v1/admin/users?ids=nope').set(bearer(ops))).status).toBe(
      422,
    );
  });
});
