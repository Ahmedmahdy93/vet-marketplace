import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ProblemDetailsSchema } from '@vet/contracts';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { CurrentUser, Roles } from '../../src/shared/auth/index.js';
import type { Principal } from '../../src/shared/auth/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

/** Stands in for an admin route and an ops route. */
@Controller('probe')
class StaffProbeController {
  @Get('ops')
  @Roles('ops')
  ops(@CurrentUser() principal: Principal): { userId: string; roles: readonly string[] } {
    return { userId: principal.userId, roles: principal.roles };
  }

  @Get('admin')
  @Roles('admin')
  admin(): { ok: true } {
    return { ok: true };
  }
}

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    name: string | null;
    preferredLanguage: string;
    roles: string[];
  };
}

describe('identity: sign-up, sign-in, sessions and roles', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery';
  const email = 'dr.mona@clinic.eg';

  /** The master connection, for what the API never does itself: granting a staff role, reading tables. */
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

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    process.env.AUTH_REFRESH_REUSE_GRACE_SECONDS = '0';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [StaffProbeController],
    })
      // The tests sign in far more than 20 times a minute from one address.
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

  const signIn = (identifier: string, pass: string, headers: Record<string, string> = {}) =>
    request(server())
      .post('/v1/auth/sign-in')
      .set(headers)
      .send({ identifier: identifier, password: pass });

  it('signs up with 202, and answers 202 again for a taken email', async () => {
    const first = await request(server())
      .post('/v1/auth/sign-up')
      .set('Accept-Language', 'en')
      .send({ identifier: ' Dr.Mona@Clinic.EG ', password, name: 'Dr. Mona' });
    expect(first.status).toBe(202);
    const again = await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier: email, password: 'another one' });
    expect(again.status).toBe(202);

    const users = await master<{
      email: string;
      name: string;
      preferred_language: string;
      version: string;
    }>('select email, name, preferred_language, version from identity.users');
    expect(users).toEqual([{ email, name: 'Dr. Mona', preferred_language: 'en', version: '1' }]);
    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      'select event_type, payload from identity.outbox_events order by occurred_at, id',
    );
    expect(events.map((event) => event.event_type)).toEqual([
      'identity.UserRegistered',
      'identity.SignUpRepeated',
    ]);
    expect(events[0]?.payload).toMatchObject({
      method: 'password',
      hasEmail: true,
      hasPhone: false,
      preferredLanguage: 'en',
    });
    expect(JSON.stringify(events)).not.toContain('mona');
  });

  it('refuses an identifier that is neither an email nor a phone', async () => {
    const response = await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier: 'mona', password });
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'identity.invalid_identifier' });
  });

  it('signs in, serves the profile with the token, and refuses without one', async () => {
    const response = await signIn('DR.MONA@clinic.eg', password, {
      'X-Platform': 'ios',
      'X-App-Version': '1.0.0',
    });
    expect(response.status).toBe(200);
    const session = response.body as SessionBody;
    expect(session.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(session.user).toEqual({
      id: session.user.id,
      email,
      phone: null,
      name: 'Dr. Mona',
      preferredLanguage: 'en',
      roles: [],
    });
    expect(new Date(session.accessTokenExpiresAt).getTime()).toBeGreaterThan(
      Date.now() + 14 * 60 * 1000,
    );

    const me = await request(server())
      .get('/v1/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body).toEqual(session.user);

    const sessions = await master<{ platform: string; app_version: string }>(
      'select platform, app_version from identity.sessions',
    );
    expect(sessions).toEqual([{ platform: 'ios', app_version: '1.0.0' }]);

    const anonymous = await request(server()).get('/v1/me');
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers['www-authenticate']).toBe('Bearer');
    expect(ProblemDetailsSchema.parse(anonymous.body)).toMatchObject({
      code: 'common.unauthenticated',
    });
    const garbage = await request(server()).get('/v1/me').set('Authorization', 'Bearer nope');
    expect(garbage.status).toBe(401);
  });

  it('answers a wrong password and an unknown account the same way, then locks the identifier', async () => {
    const wrong = await signIn(email, 'wrong password');
    const unknown = await signIn('nobody@clinic.eg', 'wrong password');
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toMatchObject({ code: 'identity.invalid_credentials' });
    expect(unknown.body).toMatchObject({ code: 'identity.invalid_credentials' });

    for (let i = 0; i < 4; i++) expect((await signIn(email, 'wrong password')).status).toBe(401);
    const locked = await signIn(email, password);
    expect(locked.status).toBe(429);
    const problem = ProblemDetailsSchema.parse(locked.body);
    expect(problem.code).toBe('identity.too_many_attempts');
    expect(problem.params?.retryAfterSeconds).toBeGreaterThan(800);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(800);
    expect(problem.detail).toMatch(/ثانية|ثوانٍ/u);

    const lockouts = await master<{ failed_attempts: number; locked_until: Date | null }>(
      'select failed_attempts, locked_until from identity.sign_in_lockouts',
    );
    expect(lockouts).toHaveLength(2);
    expect(lockouts.find((row) => row.failed_attempts === 5)?.locked_until).not.toBeNull();
    // Lift the lock for the rest of the tests.
    await master('delete from identity.sign_in_lockouts');
  });

  it('rotates refresh tokens, and revokes the session when a token is reused', async () => {
    const first = (await signIn(email, password)).body as SessionBody;
    const second = await request(server())
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(second.status).toBe(200);
    const rotated = second.body as SessionBody;
    expect(rotated.refreshToken).not.toBe(first.refreshToken);
    expect(rotated.accessToken).not.toBe(first.accessToken);

    const reuse = await request(server())
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body).toMatchObject({ code: 'identity.session_expired' });
    // The theft revoked the session, so the rotated token is dead too.
    const afterReuse = await request(server())
      .post('/v1/auth/refresh')
      .send({ refreshToken: rotated.refreshToken });
    expect(afterReuse.status).toBe(401);
    const revoked = await master<{ revoked_reason: string }>(
      'select revoked_reason from identity.sessions where revoked_at is not null',
    );
    expect(revoked).toEqual([{ revoked_reason: 'token_reuse' }]);
  });

  it('signs out, and a signed-out session cannot refresh', async () => {
    const session = (await signIn(email, password)).body as SessionBody;
    const out = await request(server())
      .post('/v1/auth/sign-out')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(out.status).toBe(204);
    const refresh = await request(server())
      .post('/v1/auth/refresh')
      .send({ refreshToken: session.refreshToken });
    expect(refresh.status).toBe(401);
  });

  it('changes the name and language, and the password with every other session signed out', async () => {
    const phoneSignUp = await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier: '٠١٠١٢٣٤٥٦٧٨', password });
    expect(phoneSignUp.status).toBe(202);
    const a = (await signIn('+20 101 234 5678', password)).body as SessionBody;
    const b = (await signIn('01012345678', password)).body as SessionBody;
    expect(a.user.phone).toBe('+201012345678');

    const updated = await request(server())
      .patch('/v1/me')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ name: 'Clinic Nile', preferredLanguage: 'ar' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      name: 'Clinic Nile',
      preferredLanguage: 'ar',
      phone: '+201012345678',
    });

    const wrongCurrent = await request(server())
      .put('/v1/me/password')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ currentPassword: 'not it', newPassword: 'a brand new password' });
    expect(wrongCurrent.status).toBe(422);
    expect(wrongCurrent.body).toMatchObject({ code: 'identity.current_password_wrong' });

    const changed = await request(server())
      .put('/v1/me/password')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ currentPassword: password, newPassword: 'a brand new password' });
    expect(changed.status).toBe(204);
    expect(
      (await request(server()).post('/v1/auth/refresh').send({ refreshToken: b.refreshToken }))
        .status,
    ).toBe(401);
    expect(
      (await request(server()).post('/v1/auth/refresh').send({ refreshToken: a.refreshToken }))
        .status,
    ).toBe(200);
    expect((await signIn('01012345678', password)).status).toBe(401);
    expect((await signIn('01012345678', 'a brand new password')).status).toBe(200);
  });

  it('guards staff routes by role, and admin covers ops', async () => {
    const buyer = (await signIn(email, password)).body as SessionBody;
    const forbidden = await request(server())
      .get('/v1/probe/ops')
      .set('Authorization', `Bearer ${buyer.accessToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({ code: 'common.forbidden' });

    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      buyer.user.id,
      'ops',
    ]);
    const ops = (await signIn(email, password)).body as SessionBody;
    expect(ops.user.roles).toEqual(['ops']);
    expect(
      (
        await request(server())
          .get('/v1/probe/ops')
          .set('Authorization', `Bearer ${ops.accessToken}`)
          .expect(200)
      ).body,
    ).toEqual({ userId: buyer.user.id, roles: ['ops'] });
    expect(
      (
        await request(server())
          .get('/v1/probe/admin')
          .set('Authorization', `Bearer ${ops.accessToken}`)
      ).status,
    ).toBe(403);

    await master('update identity.staff_roles set role = $2 where user_id = $1', [
      buyer.user.id,
      'admin',
    ]);
    const admin = (await signIn(email, password)).body as SessionBody;
    expect(
      (
        await request(server())
          .get('/v1/probe/ops')
          .set('Authorization', `Bearer ${admin.accessToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(server())
          .get('/v1/probe/admin')
          .set('Authorization', `Bearer ${admin.accessToken}`)
      ).status,
    ).toBe(200);
  });

  it('refuses a suspended account at sign-in', async () => {
    await master("update identity.users set status = 'suspended' where email = $1", [email]);
    const response = await signIn(email, password);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'identity.account_suspended' });
  });
});
