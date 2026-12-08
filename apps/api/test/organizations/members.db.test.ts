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

interface OrganizationBody {
  id: string;
  name: string;
  role: string;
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

describe('organizations: members and invites', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let mona: SessionBody; // the founder
  let omar: SessionBody; // joins by invite
  let sara: SessionBody; // joins later
  let clinic: OrganizationBody;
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
    request(server()).post(`/v1/organizations/${clinic.id}/invites`).set(bearer(by)).send(body);
  const accept = (who: SessionBody, code: string) =>
    request(server()).post('/v1/invites/accept').set(bearer(who)).send({ code });
  const members = (who: SessionBody) =>
    request(server()).get(`/v1/organizations/${clinic.id}/members`).set(bearer(who));
  const setRole = (by: SessionBody, userId: string, role: string) =>
    request(server())
      .patch(`/v1/organizations/${clinic.id}/members/${userId}`)
      .set(bearer(by))
      .send({ role });
  const remove = (by: SessionBody, userId: string) =>
    request(server()).delete(`/v1/organizations/${clinic.id}/members/${userId}`).set(bearer(by));

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    mona = await signUp('mona@clinic.eg', 'Dr. Mona');
    omar = await signUp('omar@clinic.eg', 'Omar');
    sara = await signUp('sara@clinic.eg', 'Sara');
    const created = await request(server())
      .post('/v1/organizations')
      .set(bearer(mona))
      .send({ name: 'Nile Vet Clinic', buyerType: 'clinic' });
    expect(created.status).toBe(201);
    clinic = created.body as OrganizationBody;
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('lets an owner create an invite whose code is shown once', async () => {
    const created = await invite(mona);
    expect(created.status).toBe(201);
    const body = created.body as InviteBody;
    expect(body.role).toBe('member');
    expect(body.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const days =
      (new Date(body.expiresAt).getTime() - new Date(body.createdAt).getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 5);
    firstCode = body.code ?? '';

    const listed = await request(server())
      .get(`/v1/organizations/${clinic.id}/invites`)
      .set(bearer(mona));
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({
      invites: [
        { id: body.id, role: 'member', createdAt: body.createdAt, expiresAt: body.expiresAt },
      ],
    });
    // Only the hash is stored.
    const [row] = await master<{ code_hash: string }>(
      'select code_hash from organizations.invites',
    );
    expect(row?.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.code_hash).not.toContain(firstCode);
  });

  it('makes whoever sends the code a member, once', async () => {
    expect(
      (await request(server()).get(`/v1/organizations/${clinic.id}`).set(bearer(omar))).status,
    ).toBe(404);
    const joined = await accept(omar, firstCode);
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({ id: clinic.id, name: 'Nile Vet Clinic', role: 'member' });
    expect((joined.body as OrganizationBody).version).toBe(clinic.version + 1);

    const mine = await request(server()).get('/v1/organizations').set(bearer(omar));
    expect(mine.body).toMatchObject({ organizations: [{ id: clinic.id, role: 'member' }] });

    const again = await accept(sara, firstCode);
    expect(again.status).toBe(422);
    expect(again.body).toMatchObject({ code: 'organizations.invite_invalid' });
    expect((await accept(sara, 'not-a-code')).status).toBe(422);
    expect(
      (await request(server()).get(`/v1/organizations/${clinic.id}/invites`).set(bearer(mona)))
        .body,
    ).toEqual({ invites: [] });
  });

  it('shows members to each other by display name, with who you are', async () => {
    const seenByOmar = await members(omar);
    expect(seenByOmar.status).toBe(200);
    expect(seenByOmar.body).toEqual({
      members: [
        {
          userId: mona.user.id,
          name: 'Dr. Mona',
          role: 'owner',
          joinedAt: expect.any(String) as string,
          isYou: false,
        },
        {
          userId: omar.user.id,
          name: 'Omar',
          role: 'member',
          joinedAt: expect.any(String) as string,
          isYou: true,
        },
      ],
    });
    expect((await members(sara)).status).toBe(404);
  });

  it('keeps invites and roles to owners, and lets a member leave and come back', async () => {
    expect((await invite(omar)).status).toBe(403);
    expect((await setRole(omar, mona.user.id, 'member')).status).toBe(403);
    expect((await remove(omar, mona.user.id)).status).toBe(403);

    expect((await remove(omar, omar.user.id)).status).toBe(204);
    expect((await members(omar)).status).toBe(404);
    expect(((await members(mona)).body as { members: MemberBody[] }).members).toHaveLength(1);

    const second = (await invite(mona)).body as InviteBody;
    expect((await accept(omar, second.code ?? '')).status).toBe(200);
    // Already a member: 409, and the invite stays open for someone else.
    const third = (await invite(mona)).body as InviteBody;
    const twice = await accept(omar, third.code ?? '');
    expect(twice.status).toBe(409);
    expect(twice.body).toMatchObject({ code: 'organizations.already_member' });
    expect((await accept(sara, third.code ?? '')).status).toBe(200);
  });

  it('refuses withdrawn and expired invites', async () => {
    const withdrawn = (await invite(mona)).body as InviteBody;
    expect(
      (
        await request(server())
          .delete(`/v1/organizations/${clinic.id}/invites/${withdrawn.id}`)
          .set(bearer(mona))
      ).status,
    ).toBe(204);
    expect(
      (
        await request(server())
          .delete(`/v1/organizations/${clinic.id}/invites/${withdrawn.id}`)
          .set(bearer(mona))
      ).status,
    ).toBe(404);
    // Sara left to try the codes afresh.
    expect((await remove(sara, sara.user.id)).status).toBe(204);
    expect((await accept(sara, withdrawn.code ?? '')).status).toBe(422);

    const expired = (await invite(mona)).body as InviteBody;
    await master(
      "update organizations.invites set created_at = now() - interval '8 days', expires_at = now() - interval '1 day' where id = $1",
      [expired.id],
    );
    expect((await accept(sara, expired.code ?? '')).status).toBe(422);
    expect(
      (await request(server()).get(`/v1/organizations/${clinic.id}/invites`).set(bearer(mona)))
        .body,
    ).toEqual({ invites: [] });
  });

  it('changes roles but never leaves the organization without an owner', async () => {
    const promoted = await setRole(mona, omar.user.id, 'owner');
    expect(promoted.status).toBe(200);
    expect(promoted.body).toMatchObject({ userId: omar.user.id, name: 'Omar', role: 'owner' });
    expect((await setRole(mona, omar.user.id, 'owner')).status).toBe(200); // no change, no error

    const demoted = await setRole(mona, mona.user.id, 'member');
    expect(demoted.status).toBe(200);
    expect(demoted.body).toMatchObject({ role: 'member', isYou: true });
    expect((await remove(mona, omar.user.id)).status).toBe(403); // no longer an owner

    const lastOwner = await setRole(omar, omar.user.id, 'member');
    expect(lastOwner.status).toBe(422);
    expect(lastOwner.body).toMatchObject({ code: 'organizations.last_owner' });
    expect((await remove(omar, omar.user.id)).status).toBe(422);
    expect((await setRole(omar, sara.user.id, 'owner')).status).toBe(404);

    expect((await remove(omar, mona.user.id)).status).toBe(204);
    expect((await members(omar)).body).toMatchObject({
      members: [{ userId: omar.user.id, role: 'owner', isYou: true }],
    });
  });

  it('caps open invites at twenty', async () => {
    const [open] = await master<{ n: number }>(
      'select count(*)::int as n from organizations.invites where organization_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()',
      [clinic.id],
    );
    let created = 0;
    let refused: request.Response | undefined;
    for (let i = 0; i < 25 && refused === undefined; i += 1) {
      const response = await invite(omar, { role: 'owner' });
      if (response.status === 201) created += 1;
      else refused = response;
    }
    expect(created + (open?.n ?? 0)).toBe(20);
    expect(refused?.status).toBe(422);
    expect(refused?.body).toMatchObject({ code: 'organizations.too_many_invites' });
    expect(JSON.stringify(refused?.body)).toContain('20');
  });

  it('records every change as an event of the organization', async () => {
    const events = await master<{
      event_type: string;
      sequence_number: string;
      payload: Record<string, unknown>;
    }>(
      "select event_type, sequence_number, payload from organizations.outbox_events where aggregate_id = $1 and event_type <> 'organizations.OrganizationCreated' order by sequence_number",
      [clinic.id],
    );
    expect(events.map((event) => event.event_type)).toEqual([
      'organizations.MemberJoined',
      'organizations.MemberRemoved',
      'organizations.MemberJoined',
      'organizations.MemberJoined',
      'organizations.MemberRemoved',
      'organizations.MemberRoleChanged',
      'organizations.MemberRoleChanged',
      'organizations.MemberRemoved',
    ]);
    expect(events[0]?.payload).toEqual({
      organizationId: clinic.id,
      userId: omar.user.id,
      role: 'member',
      inviteId: expect.any(String) as string,
    });
    const numbers = events.map((event) => Number(event.sequence_number));
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(Math.min(...numbers)).toBeGreaterThan(clinic.version);
  });
});
