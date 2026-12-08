import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ProblemDetailsSchema } from '@vet/contracts';
import { exportJWK, generateKeyPair, type JSONWebKeySet, SignJWT } from 'jose';
import { createHash } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import {
  SOCIAL_SIGN_IN_CONFIG,
  type SocialSignInConfig,
} from '../../src/modules/identity/infrastructure/social-sign-in.config.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];
type Provider = 'google' | 'apple';

interface SessionBody {
  accessToken: string;
  user: { id: string; email: string | null; name: string | null; roles: string[] };
}

const GOOGLE_WEB = 'web.apps.googleusercontent.com';
const APPLE_APP = 'com.grepti.vet';

describe('identity: sign-in with Google and Apple, feature switches', () => {
  let database: TestDatabase;
  let app: INestApplication;
  let jwksServer: http.Server;
  let keys: { privateKey: CryptoKey; jwks: JSONWebKeySet };
  let jwksAnswer: 'keys' | 'down' = 'keys';
  const appleClientIds = [APPLE_APP, 'com.grepti.vet.web'];
  const config: SocialSignInConfig = {
    google: {
      issuers: ['https://accounts.google.com', 'accounts.google.com'],
      jwksUri: '',
      clientIds: [GOOGLE_WEB, 'ios.apps.googleusercontent.com'],
    },
    apple: { issuers: ['https://appleid.apple.com'], jwksUri: '', clientIds: appleClientIds },
  };
  const server = (): App => app.getHttpServer() as App;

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

  /** An ID token as the provider would mint it, signed with the test key. */
  async function idToken(
    provider: Provider,
    claims: Record<string, unknown>,
    options: { audience?: string; issuer?: string; kid?: string; expired?: boolean } = {},
  ): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: options.kid ?? 'test-1' })
      .setIssuer(options.issuer ?? config[provider].issuers[0] ?? '')
      .setAudience(options.audience ?? config[provider].clientIds[0] ?? '')
      .setIssuedAt(now - (options.expired ? 7200 : 0))
      .setExpirationTime(now + (options.expired ? -3600 : 3600))
      .sign(keys.privateKey);
  }

  const providerSignIn = (provider: Provider, body: Record<string, unknown>) =>
    request(server()).post(`/v1/auth/sign-in/${provider}`).send(body);

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    keys = {
      privateKey: pair.privateKey,
      jwks: { keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'test-1', alg: 'RS256' }] },
    };
    jwksServer = http.createServer((_req, res) => {
      if (jwksAnswer === 'down') {
        res.statusCode = 503;
        res.end();
        return;
      }
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(keys.jwks));
    });
    await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
    const { port } = jwksServer.address() as AddressInfo;
    Object.assign(config.google, { jwksUri: `http://127.0.0.1:${String(port)}/google` });
    Object.assign(config.apple, { jwksUri: `http://127.0.0.1:${String(port)}/apple` });

    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SOCIAL_SIGN_IN_CONFIG)
      .useValue(config)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
    await new Promise<void>((resolve) => {
      jwksServer.close(() => {
        resolve();
      });
    });
  });

  it('tells clients which features are on, without a token', async () => {
    const response = await request(server()).get('/v1/features');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      buyer_verification: false,
      sms_otp: false,
      quotes: true,
      social_login: true,
    });
  });

  let googleUserId = '';

  it('opens an account from a verified Google email, then finds it again by subject', async () => {
    const token = await idToken('google', {
      sub: 'google-subject-1',
      email: 'Vet.Clinic.Test@gmail.com',
      email_verified: true,
      name: 'Dr. Test',
    });
    const first = await providerSignIn('google', { idToken: token });
    expect(first.status).toBe(200);
    const session = first.body as SessionBody;
    expect(session.user).toMatchObject({ email: 'vet.clinic.test@gmail.com', name: 'Dr. Test' });
    googleUserId = session.user.id;

    const users = await master<{
      password_hash: string | null;
      email_verified_at: Date | null;
    }>('select password_hash, email_verified_at from identity.users where id = $1', [googleUserId]);
    expect(users[0]?.password_hash).toBeNull();
    expect(users[0]?.email_verified_at).not.toBeNull();
    const logins = await master<{ provider: string; subject: string; user_id: string }>(
      'select provider, subject, user_id from identity.external_logins',
    );
    expect(logins).toEqual([
      { provider: 'google', subject: 'google-subject-1', user_id: googleUserId },
    ]);
    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      'select event_type, payload from identity.outbox_events',
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({
      userId: googleUserId,
      method: 'google',
      hasEmail: true,
    });
    expect(JSON.stringify(events)).not.toContain('gmail');

    const again = await providerSignIn('google', {
      idToken: await idToken('google', {
        sub: 'google-subject-1',
        email: 'other@gmail.com',
        email_verified: true,
      }),
    });
    expect(again.status).toBe(200);
    expect((again.body as SessionBody).user.id).toBe(googleUserId);
    expect(await master('select 1 from identity.external_logins')).toHaveLength(1);

    const me = await request(server())
      .get('/v1/me')
      .set('Authorization', `Bearer ${(again.body as SessionBody).accessToken}`);
    expect(me.status).toBe(200);
  });

  it('joins the account that already has the verified email, and keeps its password', async () => {
    const password = 'correct horse battery';
    await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier: 'owner@clinic.test', password, name: 'Owner' });
    const byPassword = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier: 'owner@clinic.test', password });
    expect(byPassword.status).toBe(200);
    const userId = (byPassword.body as SessionBody).user.id;

    const byGoogle = await providerSignIn('google', {
      idToken: await idToken('google', {
        sub: 'google-subject-2',
        email: 'owner@clinic.test',
        email_verified: true,
        name: 'Someone Else',
      }),
    });
    expect(byGoogle.status).toBe(200);
    expect((byGoogle.body as SessionBody).user).toMatchObject({ id: userId, name: 'Owner' });
    const users = await master<{ email_verified_at: Date | null }>(
      'select email_verified_at from identity.users where id = $1',
      [userId],
    );
    expect(users[0]?.email_verified_at).not.toBeNull();

    const stillByPassword = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier: 'owner@clinic.test', password });
    expect(stillByPassword.status).toBe(200);
  });

  it('signs in with Apple: hashed nonce, private relay email and the name from the client', async () => {
    const nonce = 'client-nonce-0123456789';
    const token = await idToken('apple', {
      sub: 'apple-subject-1',
      email: 'abc123@privaterelay.appleid.com',
      email_verified: 'true',
      is_private_email: 'true',
      nonce: createHash('sha256').update(nonce, 'utf8').digest('hex'),
      nonce_supported: true,
    });
    const response = await providerSignIn('apple', { idToken: token, nonce, name: 'Apple Person' });
    expect(response.status).toBe(200);
    expect((response.body as SessionBody).user).toMatchObject({
      email: 'abc123@privaterelay.appleid.com',
      name: 'Apple Person',
    });

    const wrongNonce = await providerSignIn('apple', {
      idToken: token,
      nonce: 'another-nonce-value',
    });
    expect(wrongNonce.status).toBe(401);
    expect(wrongNonce.body).toMatchObject({ code: 'identity.invalid_credentials' });
    const noNonce = await providerSignIn('apple', { idToken: token });
    expect(noNonce.status).toBe(401);
    const unexpectedNonce = await providerSignIn('google', {
      idToken: await idToken('google', {
        sub: 'google-subject-1',
        email: 'x@gmail.com',
        email_verified: true,
      }),
      nonce: 'the-token-has-none',
    });
    expect(unexpectedNonce.status).toBe(401);
  });

  it('refuses a token for another audience, issuer or key, or past its expiry', async () => {
    const subject = { sub: 'google-subject-1', email: 'x@gmail.com', email_verified: true };
    for (const token of [
      await idToken('google', subject, { audience: 'someone-elses-client-id' }),
      await idToken('google', subject, { issuer: 'https://accounts.example.com' }),
      await idToken('google', subject, { kid: 'unknown-key' }),
      await idToken('google', subject, { expired: true }),
      'not-a-token-at-all.not-a-token-at-all.not-a-token-at-all',
    ]) {
      const response = await providerSignIn('google', { idToken: token });
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'identity.invalid_credentials' });
    }
  });

  it('opens no account from an unverified email', async () => {
    const response = await providerSignIn('google', {
      idToken: await idToken('google', {
        sub: 'google-subject-3',
        email: 'unverified@example.com',
        email_verified: false,
      }),
    });
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'identity.email_not_verified' });
    expect(
      await master('select 1 from identity.users where email = $1', ['unverified@example.com']),
    ).toHaveLength(0);
  });

  it('refuses a suspended account', async () => {
    await master('update identity.users set status = $2 where id = $1', [
      googleUserId,
      'suspended',
    ]);
    const response = await providerSignIn('google', {
      idToken: await idToken('google', { sub: 'google-subject-1' }),
    });
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'identity.account_suspended' });
    await master('update identity.users set status = $2 where id = $1', [googleUserId, 'active']);
  });

  it('lets an admin turn social login off, which closes the routes and tells clients', async () => {
    expect((await request(server()).get('/v1/admin/features')).status).toBe(401);

    const password = 'correct horse battery';
    await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier: 'staff@clinic.test', password });
    const signInAsStaff = async (): Promise<string> => {
      const response = await request(server())
        .post('/v1/auth/sign-in')
        .send({ identifier: 'staff@clinic.test', password });
      return (response.body as SessionBody).accessToken;
    };
    const staffId = (
      await master<{ id: string }>('select id from identity.users where email = $1', [
        'staff@clinic.test',
      ])
    )[0]?.id;
    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      staffId,
      'ops',
    ]);
    const opsToken = await signInAsStaff();

    const list = await request(server())
      .get('/v1/admin/features')
      .set('Authorization', `Bearer ${opsToken}`);
    expect(list.status).toBe(200);
    expect((list.body as { switches: { key: string }[] }).switches.map((s) => s.key)).toEqual([
      'buyer_verification',
      'quotes',
      'sms_otp',
      'social_login',
    ]);
    const asOps = await request(server())
      .put('/v1/admin/features/social_login')
      .set('Authorization', `Bearer ${opsToken}`)
      .send({ enabled: false });
    expect(asOps.status).toBe(403);
    expect(asOps.body).toMatchObject({ code: 'common.forbidden' });

    await master('update identity.staff_roles set role = $2 where user_id = $1', [
      staffId,
      'admin',
    ]);
    const adminToken = await signInAsStaff();
    const off = await request(server())
      .put('/v1/admin/features/social_login')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: false });
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ key: 'social_login', enabled: false, updatedBy: staffId });
    expect(
      (
        await request(server())
          .put('/v1/admin/features/unknown_switch')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enabled: false })
      ).status,
    ).toBe(422);

    const features = await request(server()).get('/v1/features');
    expect(features.body).toMatchObject({ social_login: false });
    const closed = await providerSignIn('google', {
      idToken: await idToken('google', { sub: 'google-subject-1' }),
    });
    expect(closed.status).toBe(403);
    const problem = ProblemDetailsSchema.parse(closed.body);
    expect(problem.code).toBe('platform.feature_disabled');
    expect(problem.params?.feature).toBe('social_login');

    // Flipping to the value it already has is a no-op: no second event.
    const same = await request(server())
      .put('/v1/admin/features/social_login')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: false });
    expect(same.status).toBe(200);
    const on = await request(server())
      .put('/v1/admin/features/social_login')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: true });
    expect(on.status).toBe(200);
    // Each change publishes the switch's own event and an audit record in the same transaction,
    // both numbered with the switch's new version; the no-op flip publishes nothing.
    const events = await master<{
      event_type: string;
      payload: Record<string, unknown>;
      actor: Record<string, unknown> | null;
      sequence_number: string;
    }>(
      'select event_type, payload, actor, sequence_number from platform.outbox_events order by sequence_number, event_type',
    );
    const audit = (before: boolean, after: boolean) => ({
      action: 'feature_switch.toggled',
      entityType: 'platform.feature_switch',
      entityId: 'social_login',
      changedFields: ['enabled'],
      before: { enabled: before },
      after: { enabled: after },
    });
    expect(events).toEqual([
      {
        event_type: 'platform.AuditRecorded',
        payload: audit(true, false),
        actor: { userId: staffId },
        sequence_number: '2',
      },
      {
        event_type: 'platform.FeatureToggled',
        payload: { key: 'social_login', enabled: false },
        actor: { userId: staffId },
        sequence_number: '2',
      },
      {
        event_type: 'platform.AuditRecorded',
        payload: audit(false, true),
        actor: { userId: staffId },
        sequence_number: '3',
      },
      {
        event_type: 'platform.FeatureToggled',
        payload: { key: 'social_login', enabled: true },
        actor: { userId: staffId },
        sequence_number: '3',
      },
    ]);
  });

  it('keeps signing people in with the cached keys while the provider is down, and answers 503 for a provider with no client ids', async () => {
    jwksAnswer = 'down';
    const response = await providerSignIn('google', {
      idToken: await idToken('google', { sub: 'google-subject-1' }),
    });
    expect(response.status).toBe(200);
    jwksAnswer = 'keys';

    const configured = [...appleClientIds];
    appleClientIds.length = 0;
    const unavailable = await providerSignIn('apple', {
      idToken: await idToken('apple', { sub: 'apple-subject-1' }, { audience: APPLE_APP }),
    });
    appleClientIds.push(...configured);
    expect(unavailable.status).toBe(503);
    expect(unavailable.body).toMatchObject({ code: 'identity.sign_in_unavailable' });
    expect(unavailable.headers['retry-after']).toBe('30');
  });
});
