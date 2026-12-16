import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnUserErased } from '../../src/modules/sellers/infrastructure/on-user-erased.js';
import type { DomainEvent } from '../../src/shared/events/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  role: string | null;
  version: number;
}

interface InviteBody {
  id: string;
  role: string;
  code?: string;
  createdAt: string;
  expiresAt: string;
}

interface MemberBody {
  userId: string;
  name: string | null;
  role: string;
  joinedAt: string;
  isYou: boolean;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
}

describe('sellers: the team and its invites', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let mona: SessionBody; // applied, so the owner
  let omar: SessionBody; // joins by invite
  let sara: SessionBody; // joins later
  let seller: SellerBody;
  let firstCode = '';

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

  async function signUp(email: string, name: string): Promise<SessionBody> {
    expect(
      (await request(server()).post('/v1/auth/sign-up').send({ identifier: email, password }))
        .status,
    ).toBe(202);
    const signedIn = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier: email, password });
    expect(signedIn.status).toBe(200);
    const session = signedIn.body as SessionBody;
    expect(
      (await request(server()).patch('/v1/me').set(bearer(session)).send({ name })).status,
    ).toBe(200);
    return session;
  }

  const invite = (by: SessionBody, body: Record<string, unknown> = {}) =>
    request(server()).post(`/v1/sellers/${seller.id}/invites`).set(bearer(by)).send(body);
  const accept = (who: SessionBody, code: string) =>
    request(server()).post('/v1/seller-invites/accept').set(bearer(who)).send({ code });
  const members = (who: SessionBody) =>
    request(server()).get(`/v1/sellers/${seller.id}/members`).set(bearer(who));
  const setRole = (by: SessionBody, userId: string, role: string) =>
    request(server())
      .patch(`/v1/sellers/${seller.id}/members/${userId}`)
      .set(bearer(by))
      .send({ role });
  const remove = (by: SessionBody, userId: string) =>
    request(server()).delete(`/v1/sellers/${seller.id}/members/${userId}`).set(bearer(by));

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    mona = await signUp('mona@deltavet.eg', 'Mona');
    omar = await signUp('omar@deltavet.eg', 'Omar');
    sara = await signUp('sara@deltavet.eg', 'Sara');
    const created = await request(server()).post('/v1/sellers').set(bearer(mona)).send({
      name: 'Delta Vet',
      legalName: 'Delta Veterinary Trading',
      commercialRegisterNumber: '98765',
      taxNumber: '555666777',
      regionCode: 'EG-DK',
      city: 'Mansoura',
      addressLine: '5 Gomhoria St',
    });
    expect(created.status).toBe(201);
    seller = created.body as SellerBody;
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('an owner invites, the invitee joins with the code, and the code works once', async () => {
    const created = await invite(mona);
    expect(created.status).toBe(201);
    const body = created.body as InviteBody;
    expect(body.role).toBe('member');
    expect(body.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    firstCode = body.code ?? '';

    // Open invites show without their codes.
    const open = await request(server()).get(`/v1/sellers/${seller.id}/invites`).set(bearer(mona));
    expect(open.status).toBe(200);
    expect((open.body as { invites: InviteBody[] }).invites).toEqual([
      { id: body.id, role: 'member', createdAt: body.createdAt, expiresAt: body.expiresAt },
    ]);

    const joined = await accept(omar, firstCode);
    expect(joined.status).toBe(200);
    expect((joined.body as SellerBody).role).toBe('member');
    expect((joined.body as SellerBody).id).toBe(seller.id);

    const used = await accept(sara, firstCode);
    expect(used.status).toBe(422);
    expect((used.body as ProblemBody).code).toBe('sellers.invite_invalid');

    const list = await members(omar);
    expect(list.status).toBe(200);
    expect((list.body as { members: MemberBody[] }).members).toMatchObject([
      { userId: mona.user.id, name: 'Mona', role: 'owner', isYou: false },
      { userId: omar.user.id, name: 'Omar', role: 'member', isYou: true },
    ]);
    expect(JSON.stringify(list.body)).not.toContain('@deltavet.eg');
  });

  it('refuses wrong, withdrawn and unknown codes, and a second join', async () => {
    const malformed = await accept(sara, 'short');
    expect(malformed.status).toBe(422);
    expect((malformed.body as ProblemBody).code).toBe('common.validation_failed');

    const unknown = await accept(sara, 'AAAAAAAAAAAAAAAAAAAAAA');
    expect(unknown.status).toBe(422);
    expect((unknown.body as ProblemBody).code).toBe('sellers.invite_invalid');

    const withdrawn = await invite(mona, { role: 'owner' });
    const withdrawnBody = withdrawn.body as InviteBody;
    expect(
      (
        await request(server())
          .delete(`/v1/sellers/${seller.id}/invites/${withdrawnBody.id}`)
          .set(bearer(mona))
      ).status,
    ).toBe(204);
    const revoked = await accept(sara, withdrawnBody.code ?? '');
    expect(revoked.status).toBe(422);
    expect((revoked.body as ProblemBody).code).toBe('sellers.invite_invalid');

    // Someone already on the team cannot join again; the invite stays open for someone else.
    const spare = (await invite(mona)).body as InviteBody;
    const again = await accept(omar, spare.code ?? '');
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('sellers.already_member');
    const joined = await accept(sara, spare.code ?? '');
    expect(joined.status).toBe(200);
  });

  it('members cannot invite or change roles; owners can, but an owner must remain', async () => {
    expect((await invite(omar)).status).toBe(403);
    expect((await setRole(omar, sara.user.id, 'owner')).status).toBe(403);
    expect((await setRole(mona, '019400aa-0000-7000-8000-000000000009', 'owner')).status).toBe(404);

    const promoted = await setRole(mona, omar.user.id, 'owner');
    expect(promoted.status).toBe(200);
    expect((promoted.body as MemberBody).role).toBe('owner');

    // Two owners: either may step down.
    const demoted = await setRole(omar, mona.user.id, 'member');
    expect(demoted.status).toBe(200);
    expect((demoted.body as MemberBody).role).toBe('member');

    // One owner left: they can neither step down nor leave.
    const lastOwner = await setRole(omar, omar.user.id, 'member');
    expect(lastOwner.status).toBe(422);
    expect((lastOwner.body as ProblemBody).code).toBe('sellers.last_owner');
    const cannotLeave = await remove(omar, omar.user.id);
    expect(cannotLeave.status).toBe(422);
    expect((cannotLeave.body as ProblemBody).code).toBe('sellers.last_owner');

    // Back to the founder as owner.
    expect((await setRole(omar, mona.user.id, 'owner')).status).toBe(200);
  });

  it('a member leaves, an owner removes anyone, and strangers do not exist', async () => {
    expect((await remove(sara, omar.user.id)).status).toBe(403);
    expect((await remove(sara, sara.user.id)).status).toBe(204);
    expect((await remove(mona, sara.user.id)).status).toBe(404);
    expect((await setRole(mona, sara.user.id, 'owner')).status).toBe(404);
    expect((await members(sara)).status).toBe(404);
    expect((await remove(mona, omar.user.id)).status).toBe(204);

    const list = await members(mona);
    expect((list.body as { members: MemberBody[] }).members.map((m) => m.userId)).toEqual([
      mona.user.id,
    ]);

    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      "select event_type, payload from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Member%' order by sequence_number",
      [seller.id],
    );
    expect(events.map((event) => event.event_type)).toEqual([
      'sellers.MemberJoined',
      'sellers.MemberJoined',
      'sellers.MemberRoleChanged',
      'sellers.MemberRoleChanged',
      'sellers.MemberRoleChanged',
      'sellers.MemberRemoved',
      'sellers.MemberRemoved',
    ]);
    expect(events[0]?.payload).toMatchObject({
      sellerId: seller.id,
      userId: omar.user.id,
      role: 'member',
    });
    expect(JSON.stringify(events)).not.toContain('@deltavet.eg');
    expect(JSON.stringify(events)).not.toContain('Omar');

    const audits = await master<{ payload: { action: string } }>(
      "select payload from sellers.outbox_events where aggregate_id = $1 and event_type = 'sellers.AuditRecorded' and payload->>'action' like 'seller.member_%' order by sequence_number",
      [seller.id],
    );
    expect(audits.map((audit) => audit.payload.action)).toEqual([
      'seller.member_joined',
      'seller.member_joined',
      'seller.member_role_changed',
      'seller.member_role_changed',
      'seller.member_role_changed',
      'seller.member_removed',
      'seller.member_removed',
    ]);
  });

  it('forgets the memberships of an erased user and keeps the business', async () => {
    const code = ((await invite(mona)).body as InviteBody).code ?? '';
    expect((await accept(omar, code)).status).toBe(200);
    const event: DomainEvent = {
      id: '01937b3e-0000-7000-8000-000000000002',
      type: 'identity.UserErased',
      schemaVersion: 1,
      aggregateType: 'user',
      aggregateId: omar.user.id,
      sequenceNumber: 3,
      payload: { userId: omar.user.id },
      actor: null,
      requestContext: null,
      occurredAt: new Date().toISOString(),
    };
    await app.get(OnUserErased).handle(event);
    await app.get(OnUserErased).handle(event); // a redelivery changes nothing
    const list = await members(mona);
    expect((list.body as { members: MemberBody[] }).members.map((m) => m.userId)).toEqual([
      mona.user.id,
    ]);
    const rows = await master<{ legal_name: string; status: string }>(
      'select legal_name, status from sellers.sellers where id = $1',
      [seller.id],
    );
    expect(rows).toEqual([{ legal_name: 'Delta Veterinary Trading', status: 'pending' }]);
  });
});
