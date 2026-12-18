import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONSENT_POLICY_VERSION } from '@vet/analytics-events';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import {
  EMAIL_SENDER,
  type EmailMessage,
  SMS_SENDER,
  type SmsMessage,
} from '../../src/modules/identity/application/ports.js';
import { Consents } from '../../src/modules/identity/application/consents.js';
import { IdentityMaintenance } from '../../src/modules/identity/infrastructure/identity-maintenance.js';
import { OnUserErased } from '../../src/modules/organizations/infrastructure/on-user-erased.js';
import type { DomainEvent } from '../../src/shared/events/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string | null; phone: string | null };
}

describe('identity: consent, password reset and erasure', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const emails: EmailMessage[] = [];
  const texts: SmsMessage[] = [];
  let emailFails = false;
  const email = 'dr.mona@clinic.eg';
  const password = 'correct horse battery';
  const newPassword = 'new battery staple 2';
  const visitorId = 'visitor-abc12345';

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

  const count = async (sql: string, values: unknown[] = []): Promise<number> =>
    (await master<{ n: number }>(sql, values))[0]?.n ?? -1;

  const signUp = (identifier: string, visitor?: string) =>
    request(server())
      .post('/v1/auth/sign-up')
      .set(visitor === undefined ? {} : { 'X-Visitor-Id': visitor })
      .send({ identifier, password });
  const signIn = (identifier: string, pwd: string, visitor?: string) =>
    request(server())
      .post('/v1/auth/sign-in')
      .set(visitor === undefined ? {} : { 'X-Visitor-Id': visitor })
      .send({ identifier, password: pwd });
  const requestReset = (identifier: string) =>
    request(server()).post('/v1/auth/password-reset/request').send({ identifier });
  const confirmReset = (body: Record<string, unknown>) =>
    request(server()).post('/v1/auth/password-reset/confirm').send(body);
  const codeIn = (text: string | undefined): string => /[0-9]{6}/.exec(text ?? '')?.[0] ?? '';
  const bearer = (session: SessionBody) => ({ Authorization: `Bearer ${session.accessToken}` });

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_SENDER)
      .useValue({
        send: (message: EmailMessage): Promise<void> => {
          if (emailFails) return Promise.reject(new Error('provider down'));
          emails.push(message);
          return Promise.resolve();
        },
      })
      .overrideProvider(SMS_SENDER)
      .useValue({
        send: (message: SmsMessage): Promise<void> => {
          texts.push(message);
          return Promise.resolve();
        },
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  describe('consent records', () => {
    it("records a visitor's banner choice and makes it the user's at sign-up", async () => {
      const choice = { purpose: 'analytics', granted: true, policyVersion: CONSENT_POLICY_VERSION };
      expect(
        (
          await request(server())
            .post('/v1/consents')
            .send({ visitorId, ...choice })
        ).status,
      ).toBe(204);
      const short = await request(server())
        .post('/v1/consents')
        .send({ visitorId: 'short', ...choice });
      expect(short.status).toBe(422);

      expect((await signUp(email, visitorId)).status).toBe(202);
      // Copied at sign-up, before any sign-in, so the registration's server event finds it.
      expect(
        await count(
          "select count(*)::int as n from identity.consent_records where subject_kind = 'user'",
        ),
      ).toBe(1);
      const session = (await signIn(email, password, visitorId)).body as SessionBody;
      const current = await request(server()).get('/v1/me/consents').set(bearer(session));
      expect(current.status).toBe(200);
      expect(current.body).toEqual({
        consents: [{ ...choice, recordedAt: expect.any(String) as string }],
      });
      // Copied once at sign-up; the sign-in found the same choice and added nothing.
      expect(
        await count(
          "select count(*)::int as n from identity.consent_records where subject_kind = 'user'",
        ),
      ).toBe(1);
    });

    it('takes a changed mind as a new record and answers with the latest', async () => {
      const session = (await signIn(email, password)).body as SessionBody;
      const withdrawn = await request(server())
        .post('/v1/me/consents')
        .set(bearer(session))
        .send({ purpose: 'analytics', granted: false, policyVersion: CONSENT_POLICY_VERSION });
      expect(withdrawn.status).toBe(204);
      const current = await request(server()).get('/v1/me/consents').set(bearer(session));
      expect(current.body).toMatchObject({ consents: [{ purpose: 'analytics', granted: false }] });
      expect(
        await count(
          "select count(*)::int as n from identity.consent_records where subject_kind = 'user'",
        ),
      ).toBe(2);
      // The next sign-in from that device copies the device's (older) choice again: the latest wins.
      await signIn(email, password, visitorId);
      const again = await request(server()).get('/v1/me/consents').set(bearer(session));
      expect(again.body).toMatchObject({ consents: [{ purpose: 'analytics', granted: true }] });
    });

    it('counts as consent only a choice made under the current privacy notice', async () => {
      const session = (await signIn(email, password)).body as SessionBody;
      const consents = app.get(Consents);
      const choose = async (policyVersion: string) => {
        const recorded = await request(server())
          .post('/v1/me/consents')
          .set(bearer(session))
          .send({ purpose: 'analytics', granted: true, policyVersion });
        expect(recorded.status).toBe(204);
      };
      await choose('2025-01');
      expect(await consents.isGranted(session.user.id, 'analytics')).toBe(false);
      await choose(CONSENT_POLICY_VERSION);
      expect(await consents.isGranted(session.user.id, 'analytics')).toBe(true);
    });

    it('deletes the records of subjects quiet for three years', async () => {
      await master(
        "insert into identity.consent_records (subject_kind, subject_id, purpose, granted, policy_version, recorded_at) values ('visitor', 'old-visitor-01', 'analytics', true, '2023-01', now() - interval '4 years')",
      );
      const deleted = await app.get(IdentityMaintenance).deleteStaleRows();
      expect(deleted.consents).toBe(1);
      expect(
        await count(
          'select count(*)::int as n from identity.consent_records where subject_id = $1',
          [visitorId],
        ),
      ).toBe(1);
    });
  });

  describe('password reset', () => {
    it('answers the same for unknown and known identifiers, and emails the code', async () => {
      const unknown = await requestReset('nobody@example.eg');
      expect(unknown.status).toBe(202);
      expect(unknown.body).toEqual({ resendAfterSeconds: 60, expiresInSeconds: 600 });
      expect(emails).toHaveLength(0);

      const known = await requestReset(email);
      expect(known.status).toBe(202);
      expect(known.body).toEqual(unknown.body);
      expect(emails).toHaveLength(1);
      expect(emails[0]?.to).toBe(email);
      expect(codeIn(emails[0]?.text)).toMatch(/^[0-9]{6}$/);

      // One a minute, account or not.
      expect((await requestReset('nobody@example.eg')).status).toBe(429);
      expect((await requestReset(email)).status).toBe(429);
      expect((await requestReset('not an identifier')).status).toBe(422);
    });

    it('rejects a wrong code, then sets the password and signs every session out', async () => {
      const before = (await signIn(email, password)).body as SessionBody;
      const code = codeIn(emails.at(-1)?.text);
      const wrong = await confirmReset({
        identifier: email,
        code: code === '000000' ? '111111' : '000000',
        newPassword,
      });
      expect(wrong.status).toBe(401);
      expect(wrong.body).toMatchObject({ code: 'identity.invalid_otp' });

      expect((await confirmReset({ identifier: email, code, newPassword })).status).toBe(204);
      // Each code works once.
      expect(
        (await confirmReset({ identifier: email, code, newPassword: 'another long one' })).status,
      ).toBe(401);
      // The earlier session is out, the old password is gone, the new one works.
      const refresh = await request(server())
        .post('/v1/auth/refresh')
        .send({ refreshToken: before.refreshToken });
      expect(refresh.status).toBe(401);
      expect((await signIn(email, password)).status).toBe(401);
      expect((await signIn(email, newPassword)).status).toBe(200);
      const [user] = await master<{ email_verified_at: Date | null }>(
        'select email_verified_at from identity.users where email = $1',
        [email],
      );
      expect(user?.email_verified_at).not.toBeNull();
    });

    it('keeps the answer at 202 when the email cannot be sent, and drops the code', async () => {
      await master("update identity.otp_codes set created_at = created_at - interval '2 minutes'");
      emailFails = true;
      try {
        expect((await requestReset(email)).status).toBe(202);
      } finally {
        emailFails = false;
      }
      expect(
        await count(
          "select count(*)::int as n from identity.otp_codes where purpose = 'password_reset' and created_at > now() - interval '1 minute'",
        ),
      ).toBe(0);
    });

    it('texts the code to a phone account', async () => {
      expect((await signUp('01012345678')).status).toBe(202);
      expect((await requestReset('01012345678')).status).toBe(202);
      expect(texts).toHaveLength(1);
      expect(texts[0]?.to).toBe('+201012345678');
      expect(codeIn(texts[0]?.text)).toMatch(/^[0-9]{6}$/);
    });
  });

  describe('erasure', () => {
    it('needs the password, then clears the account and tells the other modules', async () => {
      const session = (await signIn(email, newPassword)).body as SessionBody;
      const auth = bearer(session);
      const organization = await request(server())
        .post('/v1/organizations')
        .set(auth)
        .send({ name: 'Mona Pets', buyerType: 'consumer' });
      expect(organization.status).toBe(201);
      const organizationId = (organization.body as { id: string }).id;
      const address = await request(server())
        .post(`/v1/organizations/${organizationId}/addresses`)
        .set(auth)
        .send({
          regionCode: 'EG-C',
          city: 'Cairo',
          addressLine: '1 Nile Street',
          contactName: 'Mona',
          phone: '01012345678',
        });
      expect(address.status).toBe(201);

      expect((await request(server()).post('/v1/me/erasure').set(auth).send({})).status).toBe(422);
      const wrong = await request(server())
        .post('/v1/me/erasure')
        .set(auth)
        .send({ password: 'not it at all' });
      expect(wrong.status).toBe(422);
      expect(wrong.body).toMatchObject({ code: 'identity.current_password_wrong' });

      const erased = await request(server())
        .post('/v1/me/erasure')
        .set(auth)
        .send({ password: newPassword });
      expect(erased.status).toBe(204);

      const [user] = await master(
        'select email, phone, name, password_hash, email_verified_at, status from identity.users where id = $1',
        [session.user.id],
      );
      expect(user).toEqual({
        email: null,
        phone: null,
        name: null,
        password_hash: null,
        email_verified_at: null,
        status: 'erased',
      });
      expect(
        await count('select count(*)::int as n from identity.sessions where user_id = $1', [
          session.user.id,
        ]),
      ).toBe(0);
      expect((await signIn(email, newPassword)).status).toBe(401);
      expect((await request(server()).get('/v1/me').set(auth)).status).toBe(401);
      const events = await master(
        "select aggregate_id, payload from identity.outbox_events where event_type = 'identity.UserErased'",
      );
      expect(events).toEqual([
        { aggregate_id: session.user.id, payload: { userId: session.user.id } },
      ]);

      // The Organizations module forgets the person, as the worker would on the event.
      const event: DomainEvent = {
        id: '01937b3e-0000-7000-8000-000000000001',
        type: 'identity.UserErased',
        schemaVersion: 1,
        aggregateType: 'user',
        aggregateId: session.user.id,
        sequenceNumber: 3,
        payload: { userId: session.user.id },
        actor: null,
        requestContext: null,
        occurredAt: new Date().toISOString(),
      };
      await app.get(OnUserErased).handle(event);
      await app.get(OnUserErased).handle(event); // a redelivery changes nothing
      expect(
        await count('select count(*)::int as n from organizations.members where user_id = $1', [
          session.user.id,
        ]),
      ).toBe(0);
      expect(
        await count(
          'select count(*)::int as n from organizations.addresses where organization_id = $1',
          [organizationId],
        ),
      ).toBe(0);
      const [forgotten] = await master<{ name: string }>(
        'select name from organizations.organizations where id = $1',
        [organizationId],
      );
      expect(forgotten?.name).toBe('[erased]');
    });

    it('erases an account without a password on the bearer token alone', async () => {
      const session = (await signIn('01012345678', password)).body as SessionBody;
      // Make it a passwordless account, as Google, Apple or an SMS code would have.
      await master('update identity.users set password_hash = null where id = $1', [
        session.user.id,
      ]);
      const erased = await request(server()).post('/v1/me/erasure').set(bearer(session)).send({});
      expect(erased.status).toBe(204);
      expect(
        await count("select count(*)::int as n from identity.users where status = 'erased'"),
      ).toBe(2);
    });
  });
});
