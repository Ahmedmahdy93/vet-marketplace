import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { DOCUMENT_STORAGE } from '../../src/modules/organizations/application/ports.js';
import { BuyerVerification } from '../../src/modules/organizations/application/verification.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string; roles: string[] };
}

interface OrganizationBody {
  id: string;
  verificationStatus: string;
  version: number;
}

interface VerificationBody {
  status: string;
  changes: {
    fromStatus: string;
    toStatus: string;
    source: string;
    reason: string | null;
    at: string;
  }[];
}

describe('organizations: buyer verification', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let owner: SessionBody;
  let member: SessionBody;
  let stranger: SessionBody;
  let ops: SessionBody;
  let admin: SessionBody;
  let clinic: OrganizationBody;
  let household: OrganizationBody;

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

  const verification = (who: SessionBody, organizationId = clinic.id) =>
    request(server()).get(`/v1/organizations/${organizationId}/verification`).set(bearer(who));
  const submit = (who: SessionBody, organizationId = clinic.id) =>
    request(server()).post(`/v1/organizations/${organizationId}/verification`).set(bearer(who));
  const queue = (who: SessionBody) =>
    request(server()).get('/v1/admin/verifications').set(bearer(who));
  const decide = (who: SessionBody, body: Record<string, unknown>, organizationId = clinic.id) =>
    request(server())
      .post(`/v1/admin/organizations/${organizationId}/verification`)
      .set(bearer(who))
      .send(body);
  const organization = async (who: SessionBody): Promise<OrganizationBody> =>
    (await request(server()).get(`/v1/organizations/${clinic.id}`).set(bearer(who)))
      .body as OrganizationBody;

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DOCUMENT_STORAGE)
      .useValue({
        head: () => Promise.resolve({ contentType: 'application/pdf', sizeBytes: 1234 }),
        delete: () => Promise.resolve(),
        signedDownloadUrl: () =>
          Promise.resolve({
            url: 'https://files.test/licence.pdf?signed',
            expiresAt: new Date(Date.now() + 300_000),
          }),
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    owner = await signUp('owner@clinic.eg');
    member = await signUp('member@clinic.eg');
    stranger = await signUp('stranger@example.eg');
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
    const consumer = await request(server())
      .post('/v1/organizations')
      .set(bearer(stranger))
      .send({ name: 'Sara at home', buyerType: 'consumer' });
    household = consumer.body as OrganizationBody;
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('is off until an admin turns the switch on', async () => {
    const off = await submit(owner);
    expect(off.status).toBe(403);
    expect(off.body).toMatchObject({ code: 'platform.feature_disabled' });
    expect(
      (
        await request(server())
          .put('/v1/admin/features/buyer_verification')
          .set(bearer(ops))
          .send({ enabled: true })
      ).status,
    ).toBe(403); // ops read, admins flip
    expect(
      (
        await request(server())
          .put('/v1/admin/features/buyer_verification')
          .set(bearer(admin))
          .send({ enabled: true })
      ).status,
    ).toBe(200);
  });

  it('takes a request only from an owner of a business with documents', async () => {
    const consumer = await submit(stranger, household.id);
    expect(consumer.status).toBe(422);
    expect(consumer.body).toMatchObject({ code: 'organizations.consumer_not_verifiable' });

    const bare = await submit(owner);
    expect(bare.status).toBe(422);
    expect(bare.body).toMatchObject({ code: 'organizations.verification_needs_documents' });

    const attached = await request(server())
      .post(`/v1/organizations/${clinic.id}/documents`)
      .set(bearer(owner))
      .send({
        kind: 'practice_licence',
        uploadKey: `verification-documents/2026/12/${randomUUID()}.pdf`,
      });
    expect(attached.status).toBe(201);
    expect((await submit(member)).status).toBe(403);

    const asked = await submit(owner);
    expect(asked.status).toBe(200);
    expect(asked.body).toEqual({
      status: 'pending',
      changes: [
        {
          fromStatus: 'unverified',
          toStatus: 'pending',
          source: 'buyer',
          reason: null,
          at: expect.any(String) as string,
        },
      ],
    });
    const twice = await submit(owner);
    expect(twice.status).toBe(409);
    expect(twice.body).toMatchObject({ code: 'organizations.verification_not_submittable' });

    expect((await organization(owner)).verificationStatus).toBe('pending');
    expect((await verification(member)).status).toBe(200);
    expect((await verification(stranger)).status).toBe(404);
  });

  it('shows staff the queue and the documents, and nobody else', async () => {
    expect((await queue(owner)).status).toBe(403);
    expect(
      (
        await request(server())
          .get(`/v1/admin/organizations/${clinic.id}/documents`)
          .set(bearer(owner))
      ).status,
    ).toBe(403);

    const pending = await queue(ops);
    expect(pending.status).toBe(200);
    expect(pending.body).toEqual({
      organizations: [
        {
          id: clinic.id,
          name: 'Nile Vet Clinic',
          buyerType: 'clinic',
          taxNumber: '123456789',
          submittedAt: expect.any(String) as string,
          documentCount: 1,
        },
      ],
    });

    const documents = await request(server())
      .get(`/v1/admin/organizations/${clinic.id}/documents`)
      .set(bearer(ops));
    expect(documents.status).toBe(200);
    const [document] = (documents.body as { documents: { id: string; kind: string }[] }).documents;
    expect(document?.kind).toBe('practice_licence');
    const link = await request(server())
      .get(`/v1/admin/organizations/${clinic.id}/documents/${document?.id ?? ''}/download-url`)
      .set(bearer(ops));
    expect(link.status).toBe(200);
    expect(link.body).toMatchObject({ url: 'https://files.test/licence.pdf?signed' });
    expect(
      (
        await request(server())
          .get(`/v1/admin/organizations/${randomUUID()}/documents`)
          .set(bearer(ops))
      ).status,
    ).toBe(404);
  });

  it('rejects with a reason the buyer reads, and lets the buyer ask again', async () => {
    const silent = await decide(ops, { decision: 'rejected' });
    expect(silent.status).toBe(422);
    expect(silent.body).toMatchObject({ code: 'organizations.rejection_needs_reason' });

    const before = await organization(owner);
    const rejected = await decide(ops, {
      decision: 'rejected',
      reason: 'The licence has expired; upload the renewed one.',
    });
    expect(rejected.status).toBe(200);
    expect((rejected.body as VerificationBody).status).toBe('rejected');
    expect((rejected.body as VerificationBody).changes.at(-1)).toMatchObject({
      fromStatus: 'pending',
      toStatus: 'rejected',
      source: 'staff',
      reason: 'The licence has expired; upload the renewed one.',
    });
    const after = await organization(owner);
    expect(after.verificationStatus).toBe('rejected');
    expect(after.version).toBe(before.version + 1);
    expect((await queue(ops)).body).toEqual({ organizations: [] });
    expect(((await verification(member)).body as VerificationBody).changes).toHaveLength(2);

    const again = await decide(ops, { decision: 'verified' });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'organizations.verification_not_pending' });

    expect(((await submit(owner)).body as VerificationBody).status).toBe('pending');
  });

  it('approves, tells the other modules, and answers them', async () => {
    const approved = await decide(admin, { decision: 'verified' });
    expect(approved.status).toBe(200);
    expect((approved.body as VerificationBody).status).toBe('verified');
    expect((await organization(member)).verificationStatus).toBe('verified');
    expect((await decide(ops, { decision: 'verified' })).status).toBe(409);
    expect((await submit(owner)).status).toBe(409);

    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      "select event_type, payload from organizations.outbox_events where aggregate_id = $1 and event_type like 'organizations.Buyer%' order by sequence_number",
      [clinic.id],
    );
    expect(events.map((event) => event.event_type)).toEqual([
      'organizations.BuyerVerificationRequested',
      'organizations.BuyerVerificationRejected',
      'organizations.BuyerVerificationRequested',
      'organizations.BuyerVerified',
    ]);
    expect(
      events.every(
        (event) => Object.keys(event.payload).sort().join() === 'buyerType,organizationId',
      ),
    ).toBe(true);

    // Every staff decision is also an audit record for Platform's audit log.
    const audits = await master<{ payload: Record<string, unknown> }>(
      "select payload from organizations.outbox_events where aggregate_id = $1 and event_type = 'organizations.AuditRecorded' order by sequence_number",
      [clinic.id],
    );
    expect(audits.map((event) => event.payload)).toEqual(
      ['rejected', 'verified'].map((decision) => ({
        action: 'organization.verification_decided',
        entityType: 'organizations.organization',
        entityId: clinic.id,
        changedFields: ['verificationStatus'],
        before: { verificationStatus: 'pending' },
        after: { verificationStatus: decision },
      })),
    );

    const buyerVerification = app.get(BuyerVerification);
    expect(await buyerVerification.isVerified(clinic.id)).toBe(true);
    expect(await buyerVerification.isVerified(household.id)).toBe(false);
    // Checkout and quotes wait only for a business: a consumer is never verified, so never waits.
    expect(await buyerVerification.awaitsVerification(clinic.id)).toBe(false);
    expect(await buyerVerification.awaitsVerification(household.id)).toBe(false);
    await master(
      "update organizations.organizations set verification_status = 'rejected' where id = $1",
      [clinic.id],
    );
    expect(await buyerVerification.awaitsVerification(clinic.id)).toBe(true);
  });
});
