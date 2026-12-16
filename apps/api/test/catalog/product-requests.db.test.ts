import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OBJECT_STORAGE } from '../../src/shared/storage/object-storage.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  version: number;
}

interface TermBody {
  id: string;
  translations: Record<string, { name: string; slug: string | null }>;
}

interface ProductBody {
  id: string;
  status: 'draft' | 'published';
  barcode: string | null;
  images: { id: string; url: string; position: number }[];
  translations: Record<string, { name: string }>;
  version: number;
}

interface RequestBody {
  id: string;
  sellerId: string;
  sellerName: string | null;
  requestedBy: string;
  status: 'open' | 'approved' | 'rejected' | 'withdrawn';
  productName: string;
  nameLanguage: string;
  brandText: string | null;
  barcode: string | null;
  packText: string | null;
  categoryId: string | null;
  details: string | null;
  detailsLanguage: string | null;
  images: { key: string; url: string }[];
  productId: string | null;
  reason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  version: number;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: { pointer?: string; code: string }[];
}

interface OutboxRow {
  event_type: string;
  sequence_number: string;
  payload: Record<string, unknown>;
}

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
};

const deltaApplication = {
  name: 'Delta Animal Health',
  legalName: 'Delta Animal Health LLC',
  commercialRegisterNumber: '654321',
  taxNumber: '987654321',
  regionCode: 'EG-ALX',
  city: 'Alexandria',
  addressLine: '3 Corniche',
};

describe('catalog: product requests from sellers', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const uploads = new Set<string>();
  let admin: SessionBody;
  let ops: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let buyer: SessionBody;
  let nile: SellerBody;
  let delta: SellerBody;
  let supplements: TermBody;
  let existing: ProductBody;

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
    return signIn(identifier);
  }

  async function seller(
    owner: SessionBody,
    application: Record<string, unknown>,
  ): Promise<SellerBody> {
    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(application);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    return applied.body as SellerBody;
  }

  const uploaded = (): string => {
    const key = `product-images/2026/12/${randomUUID()}.jpg`;
    uploads.add(key);
    return key;
  };
  const submit = (who: SessionBody, sellerId: string, body: Record<string, unknown>) =>
    request(server()).post(`/v1/sellers/${sellerId}/product-requests`).set(bearer(who)).send(body);
  const sellerList = (who: SessionBody, sellerId: string, query = '') =>
    request(server()).get(`/v1/sellers/${sellerId}/product-requests${query}`).set(bearer(who));
  const sellerGet = (who: SessionBody, sellerId: string, id: string) =>
    request(server()).get(`/v1/sellers/${sellerId}/product-requests/${id}`).set(bearer(who));
  const withdraw = (who: SessionBody, sellerId: string, id: string, version: number) =>
    request(server())
      .post(`/v1/sellers/${sellerId}/product-requests/${id}/withdraw`)
      .set(bearer(who))
      .send({ version });
  const adminList = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/catalog/product-requests${query}`).set(bearer(who));
  const decide = (
    who: SessionBody,
    id: string,
    decision: 'approve' | 'reject',
    body: Record<string, unknown>,
  ) =>
    request(server())
      .post(`/v1/admin/catalog/product-requests/${id}/${decision}`)
      .set(bearer(who))
      .send(body);
  const events = (aggregateId: string) =>
    master<OutboxRow>(
      'select event_type, sequence_number::text, payload from catalog.outbox_events where aggregate_id = $1 order by sequence_number, event_type',
      [aggregateId],
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) =>
          Promise.resolve(
            uploads.has(key) ? { contentType: 'image/jpeg', sizeBytes: 1234 } : undefined,
          ),
        read: () => Promise.resolve(undefined),
        write: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        signedDownloadUrl: (key: string) =>
          Promise.resolve({ url: `https://files.test/${key}`, expiresAt: new Date() }),
        createUploadPolicy: () => Promise.reject(new Error('not in this test')),
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@requests-test.eg', 'admin');
    ops = await signUp('ops@requests-test.eg', 'ops');
    nileOwner = await signUp('nile@requests-test.eg');
    deltaOwner = await signUp('delta@requests-test.eg');
    buyer = await signUp('buyer@requests-test.eg');
    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const categories = (
      (await request(server()).get('/v1/admin/catalog/terms/categories').set(bearer(admin)))
        .body as { terms: TermBody[] }
    ).terms;
    const found = categories.find(
      (category) => category.translations.en?.slug === 'supplements-and-vitamins',
    );
    if (found === undefined) throw new Error('no supplements category');
    supplements = found;
    nile = await seller(nileOwner, nileApplication);
    delta = await seller(deltaOwner, deltaApplication);
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId: supplements.id,
        barcode: '6221000000013',
        translations: { en: { name: 'Vitamin E for dogs' } },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    existing = created.body as ProductBody;
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let dewormer: RequestBody;
  let arabic: RequestBody;

  it("takes a request from the seller's team in their own words, checking the category and the photos", async () => {
    const photos = [uploaded(), uploaded()];
    const body = {
      productName: 'Dewormer plus for puppies',
      brandText: 'Bayer',
      barcode: '6221000000037',
      packText: '10 tablets',
      categoryId: supplements.id,
      details: 'إيفرمكتين 10 ملغ لكل قرص',
      imageKeys: photos,
    };
    expect((await submit(buyer, nile.id, body)).status).toBe(404);
    expect((await submit(deltaOwner, nile.id, body)).status).toBe(404);

    const badCategory = await submit(nileOwner, nile.id, { ...body, categoryId: randomUUID() });
    expect(badCategory.status).toBe(422);
    expect((badCategory.body as ProblemBody).errors).toEqual([
      expect.objectContaining({ pointer: '/categoryId', code: 'catalog.unknown_reference' }),
    ]);
    const missingPhoto = await submit(nileOwner, nile.id, {
      ...body,
      imageKeys: [photos[0], `product-images/2026/12/${randomUUID()}.jpg`],
    });
    expect(missingPhoto.status).toBe(422);
    expect(missingPhoto.body).toMatchObject({
      code: 'catalog.request_image_upload_missing',
      errors: [expect.objectContaining({ pointer: '/imageKeys/1' })],
    });
    expect(
      (await submit(nileOwner, nile.id, { ...body, imageKeys: ['claim-photos/x.jpg'] })).status,
    ).toBe(422);

    const submitted = await submit(nileOwner, nile.id, body);
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(201);
    dewormer = submitted.body as RequestBody;
    expect(dewormer).toMatchObject({
      sellerId: nile.id,
      sellerName: 'Nile Vet Supplies',
      requestedBy: nileOwner.user.id,
      status: 'open',
      productName: 'Dewormer plus for puppies',
      nameLanguage: 'en',
      brandText: 'Bayer',
      barcode: '6221000000037',
      packText: '10 tablets',
      categoryId: supplements.id,
      details: 'إيفرمكتين 10 ملغ لكل قرص',
      detailsLanguage: 'ar',
      images: photos.map((key) => ({ key, url: `https://files.test/${key}` })),
      productId: null,
      reason: null,
      decidedBy: null,
      decidedAt: null,
      version: 1,
    });
    expect((await events(dewormer.id)).map((row) => [row.event_type, row.sequence_number])).toEqual(
      [['catalog.ProductRequestSubmitted', '1']],
    );
    expect((await events(dewormer.id))[0]?.payload).toEqual({
      requestId: dewormer.id,
      sellerId: nile.id,
      status: 'open',
      productName: 'Dewormer plus for puppies',
      barcode: '6221000000037',
      categoryId: supplements.id,
      productId: null,
      reason: null,
    });

    const second = await submit(nileOwner, nile.id, { productName: 'شامبو للقطط' });
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    arabic = second.body as RequestBody;
    expect(arabic).toMatchObject({ nameLanguage: 'ar', images: [], categoryId: null });
  });

  it('shows the seller its own requests only, and staff all of them', async () => {
    const mine = await sellerList(nileOwner, nile.id);
    expect(mine.status).toBe(200);
    expect((mine.body as { requests: RequestBody[] }).requests.map((row) => row.id)).toEqual([
      arabic.id,
      dewormer.id,
    ]);
    expect((await sellerList(nileOwner, nile.id, '?status=rejected')).body).toMatchObject({
      requests: [],
    });
    expect((await sellerList(deltaOwner, delta.id)).body).toMatchObject({ requests: [] });
    expect((await sellerGet(deltaOwner, delta.id, dewormer.id)).status).toBe(404);
    expect((await sellerGet(nileOwner, nile.id, dewormer.id)).body).toMatchObject({
      id: dewormer.id,
    });
    expect((await sellerList(buyer, nile.id)).status).toBe(404);

    const all = await adminList(ops);
    expect(all.status).toBe(200);
    expect((all.body as { requests: RequestBody[] }).requests).toHaveLength(2);
    expect((await adminList(ops, `?sellerId=${delta.id}`)).body).toMatchObject({ requests: [] });
    expect((await adminList(ops, '?limit=1')).body).toMatchObject({
      requests: [{ id: arabic.id }],
      nextCursor: arabic.id,
    });
    expect((await adminList(nileOwner)).status).toBe(403);
  });

  it('lets the seller take an open request back, after which staff cannot decide it', async () => {
    expect((await withdraw(nileOwner, nile.id, arabic.id, 7)).status).toBe(409);
    const withdrawn = await withdraw(nileOwner, nile.id, arabic.id, arabic.version);
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    expect(withdrawn.body).toMatchObject({ status: 'withdrawn', version: 2, decidedAt: null });
    const again = await withdraw(nileOwner, nile.id, arabic.id, 2);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({
      code: 'catalog.request_not_open',
      params: { status: 'withdrawn' },
    });
    const late = await decide(admin, arabic.id, 'reject', { version: 2, reason: 'Too late' });
    expect(late.status).toBe(409);
    expect((await events(arabic.id)).map((row) => row.event_type)).toEqual([
      'catalog.ProductRequestSubmitted',
      'catalog.ProductRequestWithdrawn',
    ]);
  });

  it('approves a request as a new draft that takes its photos, or as a product the catalog has', async () => {
    expect(
      (await decide(ops, dewormer.id, 'approve', { version: 1, productId: existing.id })).status,
    ).toBe(403);
    expect(
      (await decide(admin, dewormer.id, 'approve', { version: 1, productId: randomUUID() })).body,
    ).toMatchObject({
      code: 'catalog.unknown_reference',
      errors: [expect.objectContaining({ pointer: '/productId' })],
    });
    expect((await decide(admin, dewormer.id, 'approve', { version: 1 })).status).toBe(422);
    expect(
      (
        await decide(admin, dewormer.id, 'approve', {
          version: 1,
          productId: existing.id,
          product: { categoryId: supplements.id, translations: { en: { name: 'x' } } },
        })
      ).status,
    ).toBe(422);

    const approved = await decide(admin, dewormer.id, 'approve', {
      version: 1,
      product: {
        categoryId: supplements.id,
        barcode: '6221000000037',
        packQuantity: 10,
        packUnitCode: 'ml',
        translations: { en: { name: 'Dewormer plus for puppies' } },
      },
    });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const body = approved.body as { request: RequestBody; product: ProductBody };
    expect(body.request).toMatchObject({
      status: 'approved',
      productId: body.product.id,
      decidedBy: admin.user.id,
      version: 2,
    });
    expect(body.request.decidedAt).not.toBeNull();
    expect(body.product).toMatchObject({
      status: 'draft',
      barcode: '6221000000037',
      translations: { en: { name: 'Dewormer plus for puppies' } },
    });
    expect(body.product.images.map((image) => image.url)).toEqual(
      dewormer.images.map((image) => image.url),
    );
    expect((await sellerGet(nileOwner, nile.id, dewormer.id)).body).toMatchObject({
      status: 'approved',
      productId: body.product.id,
    });
    expect((await events(dewormer.id)).map((row) => [row.event_type, row.sequence_number])).toEqual(
      [
        ['catalog.ProductRequestSubmitted', '1'],
        ['catalog.AuditRecorded', '2'],
        ['catalog.ProductRequestDecided', '2'],
      ],
    );
    expect((await events(dewormer.id))[1]?.payload).toMatchObject({
      action: 'product_request.approved',
      entityType: 'catalog.product_request',
      entityId: dewormer.id,
      changedFields: ['status', 'productId'],
      after: { status: 'approved', productId: body.product.id },
    });
    const decidedAgain = await decide(admin, dewormer.id, 'approve', {
      version: 2,
      productId: existing.id,
    });
    expect(decidedAgain.status).toBe(409);

    const known = (await submit(nileOwner, nile.id, { productName: 'Vitamin E for dogs' }))
      .body as RequestBody;
    const linked = await decide(admin, known.id, 'approve', {
      version: known.version,
      productId: existing.id,
    });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    expect(linked.body).toMatchObject({
      request: { status: 'approved', productId: existing.id },
      product: { id: existing.id },
    });
  });

  it('rejects a request with a reason the seller reads', async () => {
    const asked = (await submit(nileOwner, nile.id, { productName: 'Magic cure-all' }))
      .body as RequestBody;
    expect((await decide(admin, asked.id, 'reject', { version: asked.version })).status).toBe(422);
    const rejected = await decide(admin, asked.id, 'reject', {
      version: asked.version,
      reason: 'Not a veterinary product we can list.',
    });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect(rejected.body).toMatchObject({
      status: 'rejected',
      reason: 'Not a veterinary product we can list.',
      decidedBy: admin.user.id,
      version: 2,
    });
    expect((await sellerGet(nileOwner, nile.id, asked.id)).body).toMatchObject({
      status: 'rejected',
      reason: 'Not a veterinary product we can list.',
    });
    expect((await events(asked.id)).map((row) => row.event_type)).toEqual([
      'catalog.ProductRequestSubmitted',
      'catalog.AuditRecorded',
      'catalog.ProductRequestDecided',
    ]);
    expect((await adminList(ops, '?status=rejected')).body).toMatchObject({
      requests: [{ id: asked.id }],
    });
  });
});
