import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { formatCsv } from '@vet/csv';
import { UnrecoverableError } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { ProductMerges } from '../../src/modules/offers/application/product-merges.js';
import { OnProductMerged } from '../../src/modules/offers/infrastructure/on-product-merged.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OnCatalogChanged } from '../../src/modules/search/infrastructure/on-catalog-changed.js';
import type { DomainEvent, EventHandler } from '../../src/shared/events/index.js';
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
  brandId: string | null;
  manufacturerId: string | null;
  packQuantity: number | null;
  packUnitCode: string | null;
  storageClass: string;
  speciesCodes: string[];
  ingredients: { ingredientId: string; strength: string | null }[];
  images: { id: string; url: string; position: number }[];
  translations: Record<string, { name: string; description: string | null; slug: string }>;
  version: number;
  deletedAt: string | null;
  mergedIntoId: string | null;
}

interface OfferBody {
  id: string;
  productId: string;
  sellerId: string;
  status: string;
  version: number;
}

interface PairBody {
  product: { id: string; name: string; version: number };
  other: { id: string; name: string; version: number };
  score: number;
  reasons: string[];
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
}

interface OutboxEventRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  occurred_at: Date;
}

const storeApplication = {
  name: 'Grepti Store',
  legalName: 'Grepti LLC',
  commercialRegisterNumber: '111111',
  taxNumber: '111222333',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '1 Platform Street',
  isPlatform: true,
};

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
};

describe('catalog: the duplicate finder and merging', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const delivered = new Set<string>();
  const files = new Map<string, Uint8Array>();
  let admin: SessionBody;
  let ops: SessionBody;
  let nileOwner: SessionBody;
  let buyer: SessionBody;
  let supplements: TermBody;
  let bayer: TermBody;
  let maker: TermBody;
  let vitaminE: TermBody;
  let survivor: ProductBody;
  let duplicate: ProductBody;
  let unrelated: ProductBody;
  let store: SellerBody;
  let nile: SellerBody;
  let nileOnSurvivor: OfferBody;
  let nileOnDuplicate: OfferBody;
  let storeOnDuplicate: OfferBody;
  const survivorImage = `product-images/2026/12/${randomUUID()}.jpg`;
  const duplicateImages = [
    `product-images/2026/12/${randomUUID()}.jpg`,
    `product-images/2026/12/${randomUUID()}.jpg`,
  ];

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

  async function term(kind: string, name: string): Promise<TermBody> {
    const response = await request(server())
      .post(`/v1/admin/catalog/terms/${kind}`)
      .set(bearer(admin))
      .send({ translations: { en: { name } } });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as TermBody;
  }

  async function product(body: Record<string, unknown>, publish: boolean): Promise<ProductBody> {
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send(body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    if (!publish) return created.body as ProductBody;
    const draft = created.body as ProductBody;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${draft.id}/publish`)
      .set(bearer(admin))
      .send({ version: draft.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as ProductBody;
  }

  async function attach(id: string, uploadKey: string): Promise<ProductBody> {
    const response = await request(server())
      .post(`/v1/admin/catalog/products/${id}/images`)
      .set(bearer(admin))
      .send({ uploadKey });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as ProductBody;
  }

  const adminProduct = async (id: string): Promise<ProductBody> =>
    (await request(server()).get(`/v1/admin/catalog/products/${id}`).set(bearer(ops)))
      .body as ProductBody;

  async function approveSeller(id: string): Promise<SellerBody> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (current.body as SellerBody).version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerBody;
  }

  /** Delivers outbox rows of these types to a handler, as the worker would, each once per handler and in order. */
  async function deliver(
    schema: 'catalog' | 'sellers',
    types: readonly string[],
    handler: EventHandler,
  ): Promise<DomainEvent[]> {
    const rows = await master<OutboxEventRow>(
      `select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at
       from ${schema}.outbox_events where event_type = any($1)
       order by occurred_at, aggregate_id, sequence_number`,
      [types],
    );
    const events: DomainEvent[] = [];
    for (const row of rows) {
      const key = `${handler.constructor.name}:${row.id}`;
      if (delivered.has(key)) continue;
      const event: DomainEvent = {
        id: row.id,
        type: row.event_type,
        schemaVersion: row.schema_version,
        aggregateType: row.aggregate_type,
        aggregateId: row.aggregate_id,
        sequenceNumber: Number(row.sequence_number),
        payload: row.payload,
        actor: null,
        requestContext: null,
        occurredAt: row.occurred_at.toISOString(),
      };
      await handler.handle(event);
      delivered.add(key);
      events.push(event);
    }
    return events;
  }

  async function offer(sellerId: string, productId: string, unitPrice: string): Promise<OfferBody> {
    const response = await request(server())
      .post(`/v1/admin/sellers/${sellerId}/offers`)
      .set(bearer(admin))
      .send({ productId, unitPrice, onHand: 10 });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as OfferBody;
  }

  const duplicates = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/catalog/duplicates${query}`).set(bearer(who));
  const dismiss = (who: SessionBody, a: string, b: string) =>
    request(server()).put(`/v1/admin/catalog/duplicates/dismissals/${a}/${b}`).set(bearer(who));
  const restore = (who: SessionBody, a: string, b: string) =>
    request(server()).delete(`/v1/admin/catalog/duplicates/dismissals/${a}/${b}`).set(bearer(who));
  const merge = (who: SessionBody, id: string, body: Record<string, unknown>) =>
    request(server()).post(`/v1/admin/catalog/products/${id}/merge`).set(bearer(who)).send(body);
  const pairOf = (pairs: PairBody[], a: string, b: string): PairBody | undefined =>
    pairs.find(
      (pair) =>
        (pair.product.id === a && pair.other.id === b) ||
        (pair.product.id === b && pair.other.id === a),
    );
  const auditActions = async (): Promise<string[]> =>
    (
      await master<{ action: string }>(
        "select payload->>'action' as action from catalog.outbox_events where event_type = 'catalog.AuditRecorded' and payload->>'action' like 'duplicates.%' order by occurred_at, sequence_number",
      )
    ).map((row) => row.action);

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) =>
          Promise.resolve(
            key.startsWith('product-images/')
              ? { contentType: 'image/jpeg', sizeBytes: 1234 }
              : undefined,
          ),
        read: (key: string) => Promise.resolve(files.get(key)),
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
    admin = await signUp('admin@merge-test.eg', 'admin');
    ops = await signUp('ops@merge-test.eg', 'ops');
    nileOwner = await signUp('nile@merge-test.eg');
    buyer = await signUp('buyer@merge-test.eg');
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
    bayer = await term('brands', 'Bayer');
    maker = await term('manufacturers', 'Bayer AG');
    vitaminE = await term('active-ingredients', 'Vitamin E');

    survivor = await product(
      {
        categoryId: supplements.id,
        barcode: '6221000000013',
        packQuantity: 100,
        packUnitCode: 'ml',
        speciesCodes: ['dog'],
        translations: {
          ar: { name: 'فيتامين هـ للكلاب', description: 'مكمل غذائي للكلاب.' },
          en: { name: 'Vitamin E for dogs', description: 'A supplement for dogs.' },
        },
      },
      true,
    );
    survivor = await attach(survivor.id, survivorImage);
    duplicate = await product(
      {
        categoryId: supplements.id,
        barcode: '6221000000020',
        brandId: bayer.id,
        manufacturerId: maker.id,
        packQuantity: 100,
        packUnitCode: 'ml',
        speciesCodes: ['cat'],
        ingredients: [{ ingredientId: vitaminE.id, strength: '200 mg' }],
        translations: {
          ar: { name: 'فيتامين هـ للكلب', description: 'مكمل غذائي.' },
          en: { name: 'Vitamin E for dog', description: 'The same supplement, listed twice.' },
        },
      },
      true,
    );
    for (const key of duplicateImages) duplicate = await attach(duplicate.id, key);
    unrelated = await product(
      {
        categoryId: supplements.id,
        translations: { en: { name: 'Calcium syrup for cats' } },
      },
      false,
    );

    const created = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const storeZones = await request(server())
      .put(`/v1/admin/sellers/${(created.body as SellerBody).id}/delivery-zones`)
      .set(bearer(admin))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'courier', fee: '30' }],
        version: (created.body as SellerBody).version,
      });
    expect(storeZones.status, JSON.stringify(storeZones.body)).toBe(200);
    store = await approveSeller((created.body as SellerBody).id);
    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const withZones = await request(server())
      .put(`/v1/sellers/${(applied.body as SellerBody).id}/delivery-zones`)
      .set(bearer(nileOwner))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'self', fee: '0' }],
        version: (applied.body as SellerBody).version,
      });
    expect(withZones.status, JSON.stringify(withZones.body)).toBe(200);
    nile = await approveSeller((applied.body as SellerBody).id);
    await deliver(
      'sellers',
      ['sellers.SellerUpdated', 'sellers.SellerApproved'],
      app.get(OnSellerChanged),
    );
    nileOnSurvivor = await offer(nile.id, survivor.id, '100');
    nileOnDuplicate = await offer(nile.id, duplicate.id, '90');
    storeOnDuplicate = await offer(store.id, duplicate.id, '95');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('lists pairs of products that look like one, and lets staff dismiss and restore them', async () => {
    const listed = await duplicates(ops, '?lang=en');
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    const { pairs, total } = listed.body as { pairs: PairBody[]; total: number };
    expect(total).toBe(1);
    const pair = pairOf(pairs, survivor.id, duplicate.id);
    expect(pair).toBeDefined();
    expect(pair?.score).toBeGreaterThanOrEqual(0.5);
    expect(pair?.reasons).toEqual(
      expect.arrayContaining(['similar_name', 'same_pack', 'same_category']) as string[],
    );
    expect([pair?.product.name, pair?.other.name].sort()).toEqual([
      'Vitamin E for dog',
      'Vitamin E for dogs',
    ]);
    const arabic = (await duplicates(ops)).body as {
      pairs: PairBody[];
      page: number;
      limit: number;
    };
    expect(arabic).toMatchObject({ page: 1, limit: 20 });
    expect(
      [arabic.pairs[0]?.product.name, arabic.pairs[0]?.other.name].sort((a, b) =>
        (a ?? '').localeCompare(b ?? ''),
      ),
    ).toEqual(['فيتامين هـ للكلاب', 'فيتامين هـ للكلب']);
    expect((await duplicates(ops, `?productId=${unrelated.id}`)).body).toMatchObject({ total: 0 });
    expect((await duplicates(ops, `?productId=${duplicate.id}`)).body).toMatchObject({ total: 1 });
    // The same name words, pack and category add up to the top score, and the bound is inclusive.
    expect(pair?.score).toBe(1);
    expect((await duplicates(ops, '?minScore=1')).body).toMatchObject({ total: 1 });
    expect((await duplicates(buyer)).status).toBe(403);

    expect((await dismiss(ops, survivor.id, duplicate.id)).status).toBe(403);
    expect((await dismiss(admin, survivor.id, survivor.id)).status).toBe(422);
    expect((await dismiss(admin, survivor.id, randomUUID())).status).toBe(404);
    expect((await dismiss(admin, duplicate.id, survivor.id)).status).toBe(204);
    expect((await duplicates(ops)).body).toMatchObject({ total: 0, pairs: [] });
    // Dismissing again, in the other order, changes nothing.
    expect((await dismiss(admin, survivor.id, duplicate.id)).status).toBe(204);
    expect(await auditActions()).toEqual(['duplicates.dismissed']);

    expect((await restore(admin, survivor.id, duplicate.id)).status).toBe(204);
    expect((await restore(admin, survivor.id, duplicate.id)).status).toBe(404);
    expect((await duplicates(ops)).body).toMatchObject({ total: 1 });
    expect(await auditActions()).toEqual(['duplicates.dismissed', 'duplicates.restored']);
  });

  it('refuses a merge that would lose a page or that names one product twice', async () => {
    const intoDraft = await merge(admin, unrelated.id, {
      duplicateId: duplicate.id,
      version: unrelated.version,
      duplicateVersion: duplicate.version,
    });
    expect(intoDraft.status).toBe(409);
    expect(intoDraft.body).toMatchObject({ code: 'catalog.merge_target_draft' });
    const itself = await merge(admin, survivor.id, {
      duplicateId: survivor.id,
      version: survivor.version,
      duplicateVersion: survivor.version,
    });
    expect(itself.status).toBe(422);
    expect(itself.body).toMatchObject({ code: 'catalog.merge_same_product' });
    const stale = await merge(admin, survivor.id, {
      duplicateId: duplicate.id,
      version: survivor.version,
      duplicateVersion: duplicate.version + 1,
    });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    expect(
      (
        await merge(ops, survivor.id, {
          duplicateId: duplicate.id,
          version: survivor.version,
          duplicateVersion: duplicate.version,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await merge(admin, survivor.id, {
          duplicateId: randomUUID(),
          version: survivor.version,
          duplicateVersion: 1,
        })
      ).status,
    ).toBe(404);
  });

  it('merges the duplicate: the survivor takes what it lacked, every old address leads to it, and both publish events', async () => {
    const merged = await merge(admin, survivor.id, {
      duplicateId: duplicate.id,
      version: survivor.version,
      duplicateVersion: duplicate.version,
    });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    const body = merged.body as { product: ProductBody; merged: ProductBody };
    expect(body.product).toMatchObject({
      id: survivor.id,
      status: 'published',
      barcode: '6221000000013',
      brandId: bayer.id,
      manufacturerId: maker.id,
      packQuantity: 100,
      ingredients: [{ ingredientId: vitaminE.id, strength: '200 mg' }],
      version: survivor.version + 1,
      deletedAt: null,
      mergedIntoId: null,
    });
    expect([...body.product.speciesCodes].sort()).toEqual(['cat', 'dog']);
    expect(body.product.images.map((image) => [image.position, image.url])).toEqual([
      [0, `https://files.test/${survivorImage}`],
      [1, `https://files.test/${duplicateImages[0] ?? ''}`],
      [2, `https://files.test/${duplicateImages[1] ?? ''}`],
    ]);
    expect(body.product.translations).toEqual(survivor.translations);
    expect(body.merged).toMatchObject({
      id: duplicate.id,
      mergedIntoId: survivor.id,
      version: duplicate.version + 1,
      images: [],
      translations: {},
    });
    expect(body.merged.deletedAt).not.toBeNull();
    expect(await adminProduct(duplicate.id)).toMatchObject({ mergedIntoId: survivor.id });
    expect((await duplicates(ops)).body).toMatchObject({ total: 0 });

    // The duplicate's addresses answer with the survivor, under its own current address.
    const old = await request(server()).get('/v1/catalog/products/vitamin-e-for-dog?lang=en');
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ id: survivor.id, slug: 'vitamin-e-for-dogs' });
    const oldArabic = await request(server()).get(
      `/v1/catalog/products/${encodeURIComponent('فيتامين-ه-للكلب')}`,
    );
    expect(oldArabic.status).toBe(200);
    expect(oldArabic.body).toMatchObject({ id: survivor.id });

    const events = (aggregateId: string) =>
      master<{ event_type: string; sequence_number: string; payload: Record<string, unknown> }>(
        'select event_type, sequence_number::text, payload from catalog.outbox_events where aggregate_id = $1 order by sequence_number, event_type',
        [aggregateId],
      );
    const ofDuplicate = await events(duplicate.id);
    expect(ofDuplicate.slice(-2).map((row) => [row.event_type, row.sequence_number])).toEqual([
      ['catalog.AuditRecorded', String(duplicate.version + 1)],
      ['catalog.ProductMerged', String(duplicate.version + 1)],
    ]);
    expect(ofDuplicate.at(-1)?.payload).toMatchObject({
      productId: duplicate.id,
      deleted: true,
      mergedIntoId: survivor.id,
    });
    expect(ofDuplicate.at(-2)?.payload).toMatchObject({ action: 'product.merged' });
    const ofSurvivor = await events(survivor.id);
    expect(ofSurvivor.slice(-2).map((row) => row.event_type)).toEqual([
      'catalog.AuditRecorded',
      'catalog.ProductUpdated',
    ]);
    const audit = ofSurvivor.at(-2)?.payload as {
      changedFields: string[];
      after: Record<string, unknown>;
    };
    expect(audit.changedFields).toEqual(
      expect.arrayContaining(['brandId', 'mergedFrom']) as string[],
    );
    expect(audit.after).toMatchObject({ mergedFrom: duplicate.id, brandId: bayer.id });
  });

  it('moves the offers to the survivor in Offers and drops the duplicate from Search', async () => {
    const mergedEvents = await deliver(
      'catalog',
      ['catalog.ProductMerged'],
      app.get(OnProductMerged),
    );
    expect(mergedEvents).toHaveLength(1);
    const offersOf = async (productId: string): Promise<OfferBody[]> =>
      (
        (await request(server()).get(`/v1/admin/offers?productId=${productId}`).set(bearer(ops)))
          .body as { offers: OfferBody[] }
      ).offers;
    const onSurvivor = await offersOf(survivor.id);
    const byId = (a: readonly string[], b: readonly string[]) =>
      (a[0] ?? '').localeCompare(b[0] ?? '');
    expect(onSurvivor.map((row) => [row.id, row.sellerId, row.status]).sort(byId)).toEqual(
      [
        [nileOnSurvivor.id, nile.id, 'active'],
        [nileOnDuplicate.id, nile.id, 'withdrawn'],
        [storeOnDuplicate.id, store.id, 'active'],
      ].sort(byId),
    );
    expect(await offersOf(duplicate.id)).toEqual([]);
    const live = await request(server()).get(`/v1/offers?productId=${survivor.id}&regionCode=EG-C`);
    expect(live.status).toBe(200);
    expect((live.body as { offers: { id: string }[] }).offers.map((row) => row.id).sort()).toEqual(
      [nileOnSurvivor.id, storeOnDuplicate.id].sort(),
    );

    // Delivered again, the event finds nothing left to move.
    const event = mergedEvents[0];
    if (event === undefined) throw new Error('no merge event');
    expect(await app.get(ProductMerges).apply(event)).toEqual({
      outcome: 'applied',
      moved: 0,
      withdrawn: 0,
    });
    await expect(
      app.get(OnProductMerged).handle({ ...event, payload: { productId: 'x' } }),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    // Search: the duplicate's copy is deleted and it has no documents; the survivor keeps its own.
    await deliver(
      'catalog',
      [
        'catalog.CatalogTermUpdated',
        'catalog.ProductUpdated',
        'catalog.ProductPublished',
        'catalog.ProductMerged',
      ],
      app.get(OnCatalogChanged),
    );
    expect(
      await master('select deleted from search.products where product_id = $1', [duplicate.id]),
    ).toEqual([{ deleted: true }]);
    expect(
      await master('select count(*)::int as n from search.documents where product_id = $1', [
        duplicate.id,
      ]),
    ).toEqual([{ n: 0 }]);
    expect(
      await master('select count(*)::int as n from search.documents where product_id = $1', [
        survivor.id,
      ]),
    ).toEqual([{ n: 2 }]);
  });

  it("lets a products file reach the survivor through the duplicate's id, barcode or address", async () => {
    const current = await adminProduct(survivor.id);
    const key = `catalog-imports/2026/12/${randomUUID()}.csv`;
    files.set(
      key,
      new TextEncoder().encode(
        formatCsv([
          ['id', 'barcode', 'pack_quantity', 'storage_class', 'slug_en'],
          [duplicate.id, '', '250', '', ''],
          ['', '6221000000020', '', 'chilled', ''],
          ['', '', '', '', 'vitamin-e-for-dog'],
        ]),
      ),
    );
    const imported = await request(server())
      .post('/v1/admin/catalog/imports/products')
      .set(bearer(admin))
      .send({ uploadKey: key });
    expect(imported.status, JSON.stringify(imported.body)).toBe(200);
    expect(imported.body).toMatchObject({ rows: 3, created: 0, updated: 3, unchanged: 0 });
    const after = await adminProduct(survivor.id);
    // The old barcode is the duplicate's: the survivor keeps its own. The old address, asked for, becomes current again.
    expect(after).toMatchObject({
      barcode: '6221000000013',
      packQuantity: 250,
      storageClass: 'chilled',
      version: current.version + 3,
    });
    expect(after.translations.en?.slug).toBe('vitamin-e-for-dog');
    expect(
      (await request(server()).get('/v1/catalog/products/vitamin-e-for-dogs?lang=en')).body,
    ).toMatchObject({ id: survivor.id, slug: 'vitamin-e-for-dog' });
  });
});
