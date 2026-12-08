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
  buyerType: string;
  taxNumber: string | null;
  verificationStatus: string;
  role: string;
  version: number;
  createdAt: string;
}

interface AddressBody {
  id: string;
  label: string | null;
  regionCode: string;
  city: string;
  addressLine: string;
  contactName: string;
  phone: string;
  isDefault: boolean;
}

interface RegionBody {
  code: string;
  name: string;
}

describe('organizations: buyer organizations, members and addresses', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let owner: SessionBody;
  let other: SessionBody;
  let clinic: OrganizationBody;
  let firstAddress: AddressBody;
  let secondAddress: AddressBody;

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

  async function signUp(identifier: string): Promise<SessionBody> {
    await request(server()).post('/v1/auth/sign-up').send({ identifier, password });
    const response = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier, password });
    expect(response.status).toBe(200);
    return response.body as SessionBody;
  }

  const as = (session: SessionBody): Record<string, string> => ({
    Authorization: `Bearer ${session.accessToken}`,
  });
  const create = (session: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/organizations').set(as(session)).send(body);
  const addressesOf = (organizationId: string): string =>
    `/v1/organizations/${organizationId}/addresses`;
  const address = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    regionCode: 'EG-C',
    city: 'القاهرة',
    addressLine: '12 شارع الهرم، الدور الثالث',
    contactName: 'د. منى',
    phone: '01012345678',
    ...overrides,
  });

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    owner = await signUp('dr.mona@clinic.eg');
    other = await signUp('+201098765432');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('lists the 27 governorates in Arabic by default and in English on request', async () => {
    const arabic = await request(server()).get('/v1/regions');
    expect(arabic.status).toBe(200);
    const regions = (arabic.body as { regions: RegionBody[] }).regions;
    expect(regions).toHaveLength(27);
    expect(regions).toContainEqual({ code: 'EG-C', name: 'القاهرة' });
    const collator = new Intl.Collator('ar');
    const names = regions.map((region) => region.name);
    expect(names).toEqual([...names].sort((a, b) => collator.compare(a, b)));

    const english = await request(server()).get('/v1/regions?lang=en');
    const englishRegions = (english.body as { regions: RegionBody[] }).regions;
    expect(englishRegions).toHaveLength(27);
    expect(englishRegions[0]).toEqual({ code: 'EG-ALX', name: 'Alexandria' });
    expect(englishRegions).toContainEqual({ code: 'EG-GZ', name: 'Giza' });
  });

  it('needs a signed-in user', async () => {
    const response = await request(server()).get('/v1/organizations');
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'common.unauthenticated' });
  });

  it('creates a clinic whose creator becomes the owner, and records the event', async () => {
    const response = await create(owner, {
      name: ' عيادة الأمل البيطرية ',
      buyerType: 'clinic',
      taxNumber: '123-456-789',
    });
    expect(response.status).toBe(201);
    clinic = response.body as OrganizationBody;
    expect(clinic).toMatchObject({
      name: 'عيادة الأمل البيطرية',
      buyerType: 'clinic',
      taxNumber: '123456789',
      verificationStatus: 'unverified',
      role: 'owner',
      version: 1,
    });

    const events = await master<{
      event_type: string;
      payload: Record<string, unknown>;
      actor: Record<string, unknown>;
    }>('select event_type, payload, actor from organizations.outbox_events');
    expect(events).toEqual([
      {
        event_type: 'organizations.OrganizationCreated',
        payload: { organizationId: clinic.id, buyerType: 'clinic', ownerUserId: owner.user.id },
        actor: { userId: owner.user.id },
      },
    ]);
  });

  it('refuses a tax number for a consumer, and a malformed one for anyone', async () => {
    const consumer = await create(owner, {
      name: 'منى',
      buyerType: 'consumer',
      taxNumber: '123456789',
    });
    expect(consumer.status).toBe(422);
    expect(consumer.body).toMatchObject({ code: 'organizations.consumer_has_no_tax_number' });

    const malformed = await create(owner, {
      name: 'مزرعة',
      buyerType: 'farm',
      taxNumber: '12345678A',
    });
    expect(malformed.status).toBe(422);
    expect(malformed.body).toMatchObject({ code: 'organizations.invalid_tax_number' });
  });

  it("lists only the caller's organizations and hides the others as 404", async () => {
    const mine = await request(server()).get('/v1/organizations').set(as(owner));
    expect(mine.status).toBe(200);
    expect((mine.body as { organizations: OrganizationBody[] }).organizations).toEqual([clinic]);

    const theirs = await request(server()).get('/v1/organizations').set(as(other));
    expect((theirs.body as { organizations: OrganizationBody[] }).organizations).toEqual([]);

    const peek = await request(server()).get(`/v1/organizations/${clinic.id}`).set(as(other));
    expect(peek.status).toBe(404);
    expect(peek.body).toMatchObject({ code: 'common.not_found' });

    const poke = await request(server())
      .patch(`/v1/organizations/${clinic.id}`)
      .set(as(other))
      .send({ name: 'x', version: 1 });
    expect(poke.status).toBe(404);
  });

  it('changes the name with the version the client read, and refuses a stale one', async () => {
    const changed = await request(server())
      .patch(`/v1/organizations/${clinic.id}`)
      .set(as(owner))
      .send({ name: 'عيادة الأمل', taxNumber: null, version: 1 });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ name: 'عيادة الأمل', taxNumber: null, version: 2 });

    const stale = await request(server())
      .patch(`/v1/organizations/${clinic.id}`)
      .set(as(owner))
      .send({ name: 'عيادة أخرى', version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'common.version_conflict' });

    const current = await request(server()).get(`/v1/organizations/${clinic.id}`).set(as(owner));
    expect(current.body).toMatchObject({ name: 'عيادة الأمل', version: 2 });
    clinic = current.body as OrganizationBody;
  });

  it('lets a member read the organization but not change it', async () => {
    await master(
      "insert into organizations.members (organization_id, user_id, role) values ($1, $2, 'member')",
      [clinic.id, other.user.id],
    );
    const read = await request(server()).get(`/v1/organizations/${clinic.id}`).set(as(other));
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ id: clinic.id, role: 'member' });

    const change = await request(server())
      .patch(`/v1/organizations/${clinic.id}`)
      .set(as(other))
      .send({ name: 'x', version: 2 });
    expect(change.status).toBe(403);
    expect(change.body).toMatchObject({ code: 'common.forbidden' });
  });

  it('checks the governorate and the phone of an address', async () => {
    const region = await request(server())
      .post(addressesOf(clinic.id))
      .set(as(owner))
      .send(address({ regionCode: 'EG-ZZ' }));
    expect(region.status).toBe(422);
    expect(region.body).toMatchObject({ code: 'organizations.unknown_region' });

    const phone = await request(server())
      .post(addressesOf(clinic.id))
      .set(as(owner))
      .send(address({ phone: '12345678' }));
    expect(phone.status).toBe(422);
    expect(phone.body).toMatchObject({ code: 'organizations.invalid_phone' });
  });

  it('makes the first address the default and moves the default on request', async () => {
    const first = await request(server())
      .post(addressesOf(clinic.id))
      .set(as(owner))
      .send(address({ isDefault: false }));
    expect(first.status).toBe(201);
    firstAddress = first.body as AddressBody;
    expect(firstAddress).toMatchObject({
      label: null,
      regionCode: 'EG-C',
      phone: '+201012345678',
      isDefault: true,
    });

    const second = await request(server())
      .post(addressesOf(clinic.id))
      .set(as(owner))
      .send(address({ label: 'فرع الجيزة', regionCode: 'EG-GZ', city: 'الجيزة', isDefault: true }));
    expect(second.status).toBe(201);
    secondAddress = second.body as AddressBody;
    expect(secondAddress).toMatchObject({ label: 'فرع الجيزة', isDefault: true });

    const list = await request(server()).get(addressesOf(clinic.id)).set(as(owner));
    expect(list.status).toBe(200);
    const listed = (list.body as { addresses: AddressBody[] }).addresses;
    expect(listed.map((item) => [item.id, item.isDefault])).toEqual([
      [secondAddress.id, true],
      [firstAddress.id, false],
    ]);
  });

  it('changes and removes an address of the organization only', async () => {
    const changed = await request(server())
      .patch(`${addressesOf(clinic.id)}/${firstAddress.id}`)
      .set(as(owner))
      .send({ contactName: 'د. أحمد', phone: '0020 109 876 5432', isDefault: true });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({
      contactName: 'د. أحمد',
      phone: '+201098765432',
      isDefault: true,
    });
    const defaults = await master<{ id: string }>(
      'select id from organizations.addresses where is_default',
    );
    expect(defaults).toEqual([{ id: firstAddress.id }]);

    const removed = await request(server())
      .delete(`${addressesOf(clinic.id)}/${secondAddress.id}`)
      .set(as(owner));
    expect(removed.status).toBe(204);
    const again = await request(server())
      .delete(`${addressesOf(clinic.id)}/${secondAddress.id}`)
      .set(as(owner));
    expect(again.status).toBe(404);

    const stranger = await create(other, { name: 'مزرعة النيل', buyerType: 'farm' });
    const farm = stranger.body as OrganizationBody;
    const crossed = await request(server())
      .patch(`${addressesOf(farm.id)}/${firstAddress.id}`)
      .set(as(other))
      .send({ city: 'طنطا' });
    expect(crossed.status).toBe(404);
    const list = await request(server()).get(addressesOf(clinic.id)).set(as(owner));
    expect((list.body as { addresses: AddressBody[] }).addresses).toHaveLength(1);
  });
});
