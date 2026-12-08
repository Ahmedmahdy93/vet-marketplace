import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { SMS_SENDER, type SmsMessage } from '../../src/modules/identity/application/ports.js';
import { IdentityMaintenance } from '../../src/modules/identity/infrastructure/identity-maintenance.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string; email: string | null; phone: string | null; name: string | null };
}

describe('identity: sign-in with an SMS code', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const sent: SmsMessage[] = [];
  let smsFails = false;
  const phone = '+201012345678';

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

  const requestCode = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
    request(server()).post('/v1/auth/otp/request').set(headers).send(body);
  const verify = (body: Record<string, unknown>) =>
    request(server()).post('/v1/auth/otp/verify').send(body);
  const lastCode = (): string => /[0-9]{6}/.exec(sent.at(-1)?.text ?? '')?.[0] ?? '';
  /** The resend limit is a minute; the tests move the last request back instead of waiting. */
  const ageCodes = () =>
    master("update identity.otp_codes set created_at = created_at - interval '2 minutes'");

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SMS_SENDER)
      .useValue({
        send: (message: SmsMessage): Promise<void> => {
          if (smsFails) return Promise.reject(new Error('provider down'));
          sent.push(message);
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

  it('is closed until the sms_otp switch is on', async () => {
    const response = await requestCode({ phone: '01012345678' });
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      code: 'platform.feature_disabled',
      params: { feature: 'sms_otp' },
    });
    await master("update platform.feature_switches set enabled = true where key = 'sms_otp'");
  });

  it('wants a phone number', async () => {
    const response = await requestCode({ phone: 'dr.mona@clinic.eg' });
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'identity.invalid_phone' });
  });

  it('sends a six-digit code in the request language and stores only hashes', async () => {
    const response = await requestCode({ phone: ' 010 1234 5678 ' });
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ resendAfterSeconds: 60, expiresInSeconds: 600 });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(phone);
    expect(sent[0]?.text).toMatch(/^رمز الدخول: [0-9]{6}\. صالح لمدة 10 دقائق\./u);

    const rows = await master<Record<string, unknown>>('select * from identity.otp_codes');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(lastCode());
    expect(JSON.stringify(rows)).not.toContain('1012345678');
  });

  it('allows one code a minute per phone', async () => {
    const response = await requestCode({ phone });
    expect(response.status).toBe(429);
    expect(response.body).toMatchObject({ code: 'identity.otp_requested_too_often' });
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts a wrong code, signs in with the right one, and refuses it a second time', async () => {
    const code = lastCode();
    const wrong = await verify({ phone, code: code === '000000' ? '000001' : '000000' });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toMatchObject({ code: 'identity.invalid_otp' });
    expect(
      (await master<{ wrong_attempts: number }>('select wrong_attempts from identity.otp_codes'))[0]
        ?.wrong_attempts,
    ).toBe(1);

    const right = await verify({ phone: '01012345678', code });
    expect(right.status).toBe(200);
    const session = right.body as SessionBody;
    expect(session.user).toMatchObject({ phone, email: null, name: null });
    const users = await master<{ password_hash: string | null; phone_verified_at: Date | null }>(
      'select password_hash, phone_verified_at from identity.users where id = $1',
      [session.user.id],
    );
    expect(users[0]).toMatchObject({ password_hash: null });
    expect(users[0]?.phone_verified_at).not.toBeNull();
    const events = await master<{ payload: Record<string, unknown> }>(
      "select payload from identity.outbox_events where event_type = 'identity.UserRegistered'",
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({ method: 'otp', hasPhone: true, hasEmail: false });

    const again = await verify({ phone, code });
    expect(again.status).toBe(401);
    const me = await request(server())
      .get('/v1/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('kills a code after five wrong tries, and sends English when asked', async () => {
    await ageCodes();
    const response = await requestCode({ phone }, { 'Accept-Language': 'en' });
    expect(response.status).toBe(202);
    expect(sent.at(-1)?.text).toMatch(
      /^Your sign-in code is [0-9]{6}\. It expires in 10 minutes\./,
    );
    const code = lastCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const wrong = await verify({ phone, code: code === '111111' ? '222222' : '111111' });
      expect(wrong.status).toBe(401);
    }
    const dead = await verify({ phone, code });
    expect(dead.status).toBe(401);
    expect(dead.body).toMatchObject({ code: 'identity.invalid_otp' });
  });

  it('signs into an existing account by its phone and marks the phone verified', async () => {
    const other = '+201098765432';
    await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier: other, password: 'correct horse battery', name: 'Dr. Mona' });
    const byPassword = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier: other, password: 'correct horse battery' });
    const userId = (byPassword.body as SessionBody).user.id;

    expect((await requestCode({ phone: other })).status).toBe(202);
    const byCode = await verify({ phone: other, code: lastCode() });
    expect(byCode.status).toBe(200);
    expect((byCode.body as SessionBody).user).toMatchObject({ id: userId, name: 'Dr. Mona' });
    const users = await master<{ phone_verified_at: Date | null }>(
      'select phone_verified_at from identity.users where id = $1',
      [userId],
    );
    expect(users[0]?.phone_verified_at).not.toBeNull();
  });

  it('answers 503 and keeps no code when the SMS cannot be sent', async () => {
    await ageCodes();
    smsFails = true;
    const response = await requestCode({ phone });
    smsFails = false;
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ code: 'identity.otp_send_failed' });
    expect(response.headers['retry-after']).toBe('30');
    const codes = await master<{ created_at: Date }>(
      'select created_at from identity.otp_codes order by created_at desc limit 1',
    );
    expect(codes[0]?.created_at.getTime()).toBeLessThan(Date.now() - 60_000);
  });

  it('sweeps codes and lockouts a day after they are stale', async () => {
    await master("update identity.otp_codes set expires_at = now() - interval '2 days'");
    await master(
      "insert into identity.sign_in_lockouts (identifier_hash, failed_attempts, first_failed_at, last_failed_at) values ($1, 1, now() - interval '3 days', now() - interval '3 days'), ($2, 1, now(), now())",
      ['a'.repeat(64), 'b'.repeat(64)],
    );
    const deleted = await app.get(IdentityMaintenance).deleteStaleRows();
    expect(deleted).toEqual({ codes: 3, lockouts: 1, consents: 0 });
    expect(await master('select 1 from identity.otp_codes')).toHaveLength(0);
    expect(await master('select 1 from identity.sign_in_lockouts')).toHaveLength(1);
  });
});
