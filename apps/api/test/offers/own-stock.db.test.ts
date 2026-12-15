import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { formatCsv, parseCsv } from '@vet/csv';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OBJECT_STORAGE } from '../../src/shared/storage/object-storage.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  status: string;
  version: number;
}

interface TermBody {
  id: string;
  translations: Record<string, { slug: string } | undefined>;
}

interface ProductBody {
  id: string;
  version: number;
  status: string;
}

interface SellerOfferBody {
  id: string;
  productId: string;
  sellerId: string;
  status: string;
  unitPrice: string;
  priceTiers: { minQuantity: number; unitPrice: string }[];
  minOrderQuantity: number;
  leadTimeDays: number;
  expiryFrom: string | null;
  note: string | null;
  stock: { onHand: number; reserved: number; available: number; averageCost: string | null };
  version: number;
}

interface ReceiptBody {
  id: string;
  offerId: string;
  quantity: number;
  unitCost: string;
  reference: string | null;
  receivedOn: string;
  onHandAfter: number;
  averageCostAfter: string;
  recordedBy: string;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: { pointer?: string; code: string; params?: Record<string, unknown> }[];
}

interface OutboxRow {
  event_type: string;
  sequence_number: string;
  payload: Record<string, unknown>;
}

const OFFER_HEADER = [
  'offer_id',
  'product_id',
  'barcode',
  'product_name',
  'status',
  'unit_price',
  'price_tiers',
  'min_order_quantity',
  'lead_time_days',
  'expiry_from',
  'expiry_to',
  'note',
  'on_hand',
  'stock_seen',
  'low_stock_threshold',
];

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

describe('own stock: receipts with a weighted average cost, and the offers CSV round trip', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const files = new Map<string, Uint8Array>();
  let admin: SessionBody;
  let ops: SessionBody;
  let nileOwner: SessionBody;
  let buyer: SessionBody;
  let store: SellerBody;
  let nile: SellerBody;
  let vitaminE: ProductBody;
  let dewormer: ProductBody;
  let antibiotic: ProductBody;
  let draft: ProductBody;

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

  async function approve(id: string): Promise<SellerBody> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (current.body as SellerBody).version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerBody;
  }

  async function publishedProduct(
    categoryId: string,
    name: string,
    barcode: string | null,
    publish = true,
  ): Promise<ProductBody> {
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId,
        ...(barcode === null ? {} : { barcode }),
        packQuantity: 100,
        packUnitCode: 'ml',
        translations: {
          ar: { name: `${name} بالعربية`, description: 'وصف المنتج.' },
          en: { name, description: `${name}, described.` },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as ProductBody;
    if (!publish) return product;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as ProductBody;
  }

  /** Delivers the seller's state events to this module's consumer, as the worker would. */
  async function deliverSellerEvents(sellerId: string): Promise<void> {
    const rows = await master<{
      id: string;
      event_type: string;
      schema_version: number;
      aggregate_type: string;
      aggregate_id: string;
      sequence_number: string;
      payload: Record<string, unknown>;
      occurred_at: Date;
    }>(
      "select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number",
      [sellerId],
    );
    const handler = app.get(OnSellerChanged);
    for (const row of rows) {
      await handler.handle({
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
      });
    }
  }

  const offerEvents = (offerId: string) =>
    master<OutboxRow>(
      'select event_type, sequence_number, payload from offers.outbox_events where aggregate_id = $1 order by sequence_number',
      [offerId],
    );
  const outboxCount = async (): Promise<number> =>
    Number(
      (await master<{ n: string }>('select count(*)::text as n from offers.outbox_events'))[0]?.n,
    );

  const adminOffer = (sellerId: string, body: Record<string, unknown>) =>
    request(server()).post(`/v1/admin/sellers/${sellerId}/offers`).set(bearer(admin)).send(body);
  const sellerOffer = (who: SessionBody, sellerId: string, offerId: string) =>
    request(server()).get(`/v1/sellers/${sellerId}/offers/${offerId}`).set(bearer(who));
  const receive = (who: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/admin/stock-receipts').set(bearer(who)).send(body);
  const receipts = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/stock-receipts${query}`).set(bearer(who));
  const exportFile = (who: SessionBody, path: string, query = '') =>
    request(server()).get(`/v1/${path}/offers/export${query}`).set(bearer(who));
  /** Puts a file in the fake bucket, as the browser would with a signed policy. */
  const upload = (content: string | Uint8Array): string => {
    const key = `offer-imports/2026/12/${randomUUID()}.csv`;
    files.set(key, typeof content === 'string' ? new TextEncoder().encode(content) : content);
    return key;
  };
  const importFile = (
    who: SessionBody,
    path: string,
    content: string | Uint8Array,
    mode?: 'apply' | 'validate',
  ) =>
    request(server())
      .post(`/v1/${path}/offers/import?lang=en`)
      .set(bearer(who))
      .send({ uploadKey: upload(content), ...(mode === undefined ? {} : { mode }) });
  const importRows = (
    who: SessionBody,
    path: string,
    records: string[][],
    mode?: 'apply' | 'validate',
  ) => importFile(who, path, formatCsv([OFFER_HEADER, ...records]), mode);
  const rowsOf = (text: string): Record<string, string>[] => {
    const [header, ...records] = parseCsv(text);
    return records.map((record) =>
      Object.fromEntries((header ?? []).map((column, at) => [column, record[at] ?? ''])),
    );
  };
  const row = (cells: Partial<Record<(typeof OFFER_HEADER)[number], string>>): string[] =>
    OFFER_HEADER.map((column) => cells[column] ?? '');

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) => {
          const file = files.get(key);
          return Promise.resolve(
            file === undefined ? undefined : { contentType: 'text/csv', sizeBytes: file.length },
          );
        },
        read: (key: string) => Promise.resolve(files.get(key)),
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
    admin = await signUp('admin@own-stock-test.eg', 'admin');
    ops = await signUp('ops@own-stock-test.eg', 'ops');
    nileOwner = await signUp('nile@own-stock-test.eg');
    buyer = await signUp('buyer@own-stock-test.eg');

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const categories = (
      (await request(server()).get('/v1/admin/catalog/terms/categories').set(bearer(admin)))
        .body as { terms: TermBody[] }
    ).terms;
    const supplements = categories.find(
      (category) => category.translations.en?.slug === 'supplements-and-vitamins',
    );
    if (supplements === undefined) throw new Error('no supplements category');
    vitaminE = await publishedProduct(supplements.id, 'Vitamin E for dogs', '6221000000013');
    dewormer = await publishedProduct(supplements.id, 'Broad dewormer', '6221000000020');
    antibiotic = await publishedProduct(supplements.id, 'Antibiotic X', null);
    draft = await publishedProduct(supplements.id, 'Unfinished product', null, false);

    const created = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    store = await approve((created.body as SellerBody).id);
    await deliverSellerEvents(store.id);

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
    nile = await approve((applied.body as SellerBody).id);
    await deliverSellerEvents(nile.id);
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let storeVitaminE: SellerOfferBody;
  let nileVitaminE: SellerOfferBody;
  let first: ReceiptBody;
  let second: ReceiptBody;

  it('records deliveries into the platform store, averaging the cost by the packs held', async () => {
    const listed = await adminOffer(store.id, {
      productId: vitaminE.id,
      unitPrice: '120',
      onHand: 4,
    });
    expect(listed.status, JSON.stringify(listed.body)).toBe(201);
    storeVitaminE = listed.body as SellerOfferBody;
    expect(storeVitaminE.stock).toMatchObject({ onHand: 4, averageCost: null });

    expect(
      (await receive(ops, { offerId: storeVitaminE.id, quantity: 6, unitCost: '12' })).status,
    ).toBe(403);
    const received = await receive(admin, {
      offerId: storeVitaminE.id,
      quantity: 6,
      unitCost: '12',
      reference: 'INV-1001',
      receivedOn: '2026-12-10',
    });
    expect(received.status, JSON.stringify(received.body)).toBe(201);
    const body = received.body as { receipt: ReceiptBody; offer: SellerOfferBody };
    first = body.receipt;
    // No cost was known for the 4 packs counted in, so the first receipt's cost stands for all 10.
    expect(first).toMatchObject({
      offerId: storeVitaminE.id,
      quantity: 6,
      unitCost: '12.00',
      reference: 'INV-1001',
      receivedOn: '2026-12-10',
      onHandAfter: 10,
      averageCostAfter: '12.00',
      recordedBy: admin.user.id,
    });
    expect(body.offer).toMatchObject({
      id: storeVitaminE.id,
      version: 1,
      stock: { onHand: 10, reserved: 0, available: 10, averageCost: '12.00' },
    });

    const again = await receive(admin, { offerId: storeVitaminE.id, quantity: 10, unitCost: '15' });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    second = (again.body as { receipt: ReceiptBody }).receipt;
    // 10 at 12 and 10 at 15: 270 / 20.
    expect(second).toMatchObject({
      quantity: 10,
      unitCost: '15.00',
      reference: null,
      receivedOn: new Date().toISOString().slice(0, 10),
      onHandAfter: 20,
      averageCostAfter: '13.50',
    });
    const now = await request(server())
      .get(`/v1/admin/offers/${storeVitaminE.id}`)
      .set(bearer(ops));
    expect(now.body).toMatchObject({ stock: { onHand: 20, averageCost: '13.50' }, version: 1 });

    const events = await offerEvents(storeVitaminE.id);
    expect(events.map((event) => event.event_type)).toEqual([
      'offers.OfferChanged', // listed
      'offers.OfferChanged', // first receipt
      'offers.AuditRecorded',
      'offers.OfferChanged', // second receipt
      'offers.AuditRecorded',
    ]);
    expect(events[1]?.payload).toMatchObject({ available: 10, inStock: true });
    expect(events[2]?.payload).toMatchObject({
      action: 'stock.received',
      entityType: 'offers.offer',
      entityId: storeVitaminE.id,
      changedFields: ['onHand', 'averageCost'],
      before: { onHand: 4, averageCost: null },
      after: { onHand: 10, averageCost: '12.00' },
    });
    expect(events[4]?.payload).toMatchObject({
      before: { onHand: 10, averageCost: '12.00' },
      after: { onHand: 20, averageCost: '13.50' },
    });
    const rows = await master<{ quantity: number; average_cost_after: string }>(
      'select quantity, average_cost_after from offers.stock_receipts where offer_id = $1 order by id',
      [storeVitaminE.id],
    );
    expect(rows).toEqual([
      { quantity: 6, average_cost_after: '12.00000' },
      { quantity: 10, average_cost_after: '13.50000' },
    ]);
  });

  it("refuses receipts for a marketplace seller's offer, a withdrawn offer and a bad cost", async () => {
    const nileListed = await request(server())
      .post(`/v1/sellers/${nile.id}/offers`)
      .set(bearer(nileOwner))
      .send({
        productId: vitaminE.id,
        unitPrice: '120',
        priceTiers: [{ minQuantity: 10, unitPrice: '110.5' }],
        minOrderQuantity: 2,
        expiryFrom: '2027-03-01',
        note: 'Cold chain kept',
        onHand: 10,
      });
    expect(nileListed.status, JSON.stringify(nileListed.body)).toBe(201);
    nileVitaminE = nileListed.body as SellerOfferBody;

    const marketplace = await receive(admin, {
      offerId: nileVitaminE.id,
      quantity: 1,
      unitCost: '1',
    });
    expect(marketplace.status).toBe(409);
    expect(marketplace.body).toMatchObject({ code: 'offers.not_own_stock' });

    const cost = await receive(admin, {
      offerId: storeVitaminE.id,
      quantity: 1,
      unitCost: '1.005',
    });
    expect(cost.status).toBe(422);
    expect(cost.body).toMatchObject({
      code: 'offers.invalid_cost',
      errors: [{ pointer: '/unitCost', code: 'offers.invalid_cost' }],
    });
    expect(
      (await receive(admin, { offerId: storeVitaminE.id, quantity: 0, unitCost: '1' })).status,
    ).toBe(422);
    expect(
      (await receive(admin, { offerId: randomUUID(), quantity: 1, unitCost: '1' })).status,
    ).toBe(404);

    const gone = await adminOffer(store.id, { productId: dewormer.id, unitPrice: '50' });
    expect(gone.status).toBe(201);
    const goneOffer = gone.body as SellerOfferBody;
    const withdrawn = await request(server())
      .post(`/v1/admin/sellers/${store.id}/offers/${goneOffer.id}/withdraw`)
      .set(bearer(admin))
      .send({ version: goneOffer.version });
    expect(withdrawn.status).toBe(200);
    const late = await receive(admin, { offerId: goneOffer.id, quantity: 1, unitCost: '1' });
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: 'offers.offer_withdrawn' });
    expect((await master('select count(*)::int as n from offers.stock_receipts'))[0]).toEqual({
      n: 2,
    });
  });

  it('lists receipts newest first, by offer, seller, product and the days received', async () => {
    const all = await receipts(ops);
    expect(all.status).toBe(200);
    expect(all.body).toEqual({ receipts: [second, first], nextCursor: null });
    expect((await receipts(buyer)).status).toBe(403);

    const ids = async (query: string): Promise<string[]> =>
      ((await receipts(ops, query)).body as { receipts: ReceiptBody[] }).receipts.map((r) => r.id);
    expect(await ids(`?offerId=${storeVitaminE.id}`)).toEqual([second.id, first.id]);
    expect(await ids(`?sellerId=${store.id}&productId=${vitaminE.id}`)).toEqual([
      second.id,
      first.id,
    ]);
    expect(await ids(`?sellerId=${nile.id}`)).toEqual([]);
    expect(await ids('?receivedTo=2026-12-10')).toEqual([first.id]);
    expect(await ids('?receivedFrom=2026-12-11')).toEqual([second.id]);
    expect(await ids('?receivedFrom=2026-12-01&receivedTo=2026-12-10')).toEqual([first.id]);

    const page = await receipts(ops, '?limit=1');
    expect(page.body).toMatchObject({ receipts: [second], nextCursor: second.id });
    expect(await ids(`?limit=1&cursor=${second.id}`)).toEqual([first.id]);
  });

  it('exports the offers a seller can edit in a spreadsheet, the count in both stock columns', async () => {
    const exported = await exportFile(nileOwner, `sellers/${nile.id}`, '?lang=en');
    expect(exported.status, exported.text).toBe(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.headers['content-disposition']).toMatch(
      /^attachment; filename="offers-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(exported.text.charCodeAt(0)).toBe(0xfeff);
    const [header] = parseCsv(exported.text);
    expect(header).toEqual(OFFER_HEADER);
    expect(rowsOf(exported.text)).toEqual([
      {
        offer_id: nileVitaminE.id,
        product_id: vitaminE.id,
        barcode: '6221000000013',
        product_name: 'Vitamin E for dogs',
        status: 'active',
        unit_price: '120.00',
        price_tiers: '10: 110.50',
        min_order_quantity: '2',
        lead_time_days: '0',
        expiry_from: '2027-03-01',
        expiry_to: '',
        note: 'Cold chain kept',
        on_hand: '10',
        stock_seen: '10',
        low_stock_threshold: '0',
      },
    ]);
    const arabic = rowsOf((await exportFile(nileOwner, `sellers/${nile.id}`)).text);
    expect(arabic[0]?.product_name).toBe('Vitamin E for dogs بالعربية');

    expect((await exportFile(buyer, `sellers/${nile.id}`)).status).toBe(404);
    expect((await exportFile(ops, `admin/sellers/${nile.id}`)).status).toBe(403);
    const template = await exportFile(nileOwner, `sellers/${nile.id}`, '?template=true');
    expect(parseCsv(template.text)).toEqual([OFFER_HEADER]);

    // Staff export the platform store the same way; the withdrawn offer is left out unless asked for.
    const storeRows = rowsOf(
      (await exportFile(admin, `admin/sellers/${store.id}`, '?lang=en')).text,
    );
    expect(storeRows.map((r) => [r.product_name, r.on_hand, r.status])).toEqual([
      ['Vitamin E for dogs', '20', 'active'],
    ]);
    const withdrawnRows = rowsOf(
      (await exportFile(admin, `admin/sellers/${store.id}`, '?lang=en&status=withdrawn')).text,
    );
    expect(withdrawnRows.map((r) => r.product_name)).toEqual(['Broad dewormer']);
  });

  it('imports a file: changes by offer id, new offers by barcode or name, counts compare-and-set', async () => {
    const records = [
      row({ offer_id: nileVitaminE.id, unit_price: '125', on_hand: '7', stock_seen: '10' }),
      row({
        barcode: '6221000000020',
        unit_price: '90',
        price_tiers: '50: 80; 10: 85',
        on_hand: '3',
      }),
      row({
        product_name: ' antibiotic x ',
        status: 'paused',
        unit_price: '200',
        lead_time_days: '2',
      }),
    ];
    const checked = await importRows(nileOwner, `sellers/${nile.id}`, records, 'validate');
    expect(checked.status, JSON.stringify(checked.body)).toBe(200);
    expect(checked.body).toEqual({
      mode: 'validate',
      rows: 3,
      created: 2,
      updated: 1,
      unchanged: 0,
    });
    const untouched = await sellerOffer(nileOwner, nile.id, nileVitaminE.id);
    expect(untouched.body).toMatchObject({
      unitPrice: '120.00',
      stock: { onHand: 10 },
      version: 1,
    });
    const before = await outboxCount();

    expect((await importRows(buyer, `sellers/${nile.id}`, records)).status).toBe(404);
    const applied = await importRows(nileOwner, `sellers/${nile.id}`, records);
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    expect(applied.body).toEqual({ mode: 'apply', rows: 3, created: 2, updated: 1, unchanged: 0 });
    const repriced = (await sellerOffer(nileOwner, nile.id, nileVitaminE.id))
      .body as SellerOfferBody;
    expect(repriced).toMatchObject({
      unitPrice: '125.00',
      priceTiers: [{ minQuantity: 10, unitPrice: '110.50' }],
      stock: { onHand: 7 },
      version: 2,
    });
    const list = (
      (await request(server()).get(`/v1/sellers/${nile.id}/offers`).set(bearer(nileOwner)))
        .body as { offers: SellerOfferBody[] }
    ).offers;
    const byProduct = (productId: string): SellerOfferBody => {
      const found = list.find((offer) => offer.productId === productId);
      if (found === undefined) throw new Error('offer missing');
      return found;
    };
    expect(byProduct(dewormer.id)).toMatchObject({
      status: 'active',
      unitPrice: '90.00',
      priceTiers: [
        { minQuantity: 10, unitPrice: '85.00' },
        { minQuantity: 50, unitPrice: '80.00' },
      ],
      stock: { onHand: 3 },
    });
    expect(byProduct(antibiotic.id)).toMatchObject({
      status: 'paused',
      unitPrice: '200.00',
      leadTimeDays: 2,
      stock: { onHand: 0 },
    });

    // The exported file sent back untouched changes nothing and publishes nothing.
    const after = await outboxCount();
    expect(after).toBeGreaterThan(before);
    const exported = (await exportFile(nileOwner, `sellers/${nile.id}`, '?lang=en')).text;
    const roundTrip = await importFile(nileOwner, `sellers/${nile.id}`, exported);
    expect(roundTrip.status, JSON.stringify(roundTrip.body)).toBe(200);
    expect(roundTrip.body).toEqual({
      mode: 'apply',
      rows: 3,
      created: 0,
      updated: 0,
      unchanged: 3,
    });
    expect(await outboxCount()).toBe(after);
  });

  it('refuses a file with a stale count or an unknown product row by row, changing nothing', async () => {
    const other = await adminOffer(store.id, { productId: antibiotic.id, unitPrice: '150' });
    expect(other.status).toBe(201);
    const response = await importRows(nileOwner, `sellers/${nile.id}`, [
      row({ offer_id: nileVitaminE.id, on_hand: '5', stock_seen: '10' }),
      row({ barcode: '0000000000000', unit_price: '10' }),
      row({ product_name: 'Vitamin E for dogs', price_tiers: '10 x 100' }),
      row({ product_id: draft.id, unit_price: '10' }),
      row({ offer_id: (other.body as SellerOfferBody).id, unit_price: '10' }),
      row({ offer_id: nileVitaminE.id, unit_price: '0' }),
      row({ offer_id: nileVitaminE.id, on_hand: '9' }),
      row({ unit_price: '10' }),
    ]);
    expect(response.status, JSON.stringify(response.body)).toBe(422);
    const problem = response.body as ProblemBody;
    expect(problem.code).toBe('offers.import_invalid');
    expect(problem.params).toEqual({ count: 8 });
    expect(problem.errors?.map((error) => [error.pointer, error.code])).toEqual([
      ['/rows/2/stock_seen', 'offers.stock_changed'],
      ['/rows/3/barcode', 'offers.unknown_product'],
      ['/rows/4/price_tiers', 'validation.invalid_format'],
      ['/rows/5/product_id', 'offers.product_not_available'],
      ['/rows/6/offer_id', 'common.not_found'],
      ['/rows/7/unit_price', 'offers.invalid_price'],
      ['/rows/8/stock_seen', 'validation.required'],
      ['/rows/9/product_id', 'validation.required'],
    ]);
    expect(problem.errors?.[0]?.params).toEqual({ onHand: 7 });
    expect((await sellerOffer(nileOwner, nile.id, nileVitaminE.id)).body).toMatchObject({
      unitPrice: '125.00',
      stock: { onHand: 7 },
    });

    const unknownColumn = await importFile(
      nileOwner,
      `sellers/${nile.id}`,
      formatCsv([
        [...OFFER_HEADER, 'cost'],
        [...row({ offer_id: nileVitaminE.id }), '1'],
      ]),
    );
    expect(unknownColumn.status).toBe(422);
    expect(unknownColumn.body).toMatchObject({
      code: 'offers.import_unknown_column',
      params: { column: 'cost' },
    });
    const missing = await request(server())
      .post(`/v1/sellers/${nile.id}/offers/import`)
      .set(bearer(nileOwner))
      .send({ uploadKey: `offer-imports/2026/12/${randomUUID()}.csv` });
    expect(missing.status).toBe(422);
    expect(missing.body).toMatchObject({ code: 'offers.import_upload_missing' });
    const wrongKind = await request(server())
      .post(`/v1/sellers/${nile.id}/offers/import`)
      .set(bearer(nileOwner))
      .send({ uploadKey: `catalog-imports/2026/12/${randomUUID()}.csv` });
    expect(wrongKind.status).toBe(422);
    expect(wrongKind.body).toMatchObject({ code: 'common.validation_failed' });
  });

  it('lets staff move the platform store by file too: a status column pauses and resumes', async () => {
    const paused = await importRows(admin, `admin/sellers/${store.id}`, [
      row({ offer_id: storeVitaminE.id, status: 'paused' }),
      row({ product_id: dewormer.id, status: 'withdrawn', unit_price: '1' }),
    ]);
    expect(paused.status, JSON.stringify(paused.body)).toBe(422);
    // The store's dewormer offer was withdrawn, so the row would list it again: a new offer cannot start withdrawn.
    expect(
      (paused.body as ProblemBody).errors?.map((error) => [error.pointer, error.code]),
    ).toEqual([['/rows/3/status', 'validation.invalid_value']]);
    expect(
      (await request(server()).get(`/v1/admin/offers/${storeVitaminE.id}`).set(bearer(ops))).body,
    ).toMatchObject({ status: 'active' });
    const pausedOnly = await importRows(admin, `admin/sellers/${store.id}`, [
      row({ offer_id: storeVitaminE.id, status: 'paused' }),
    ]);
    expect(pausedOnly.status, JSON.stringify(pausedOnly.body)).toBe(200);
    expect(pausedOnly.body).toMatchObject({ updated: 1 });
    const storeRows = rowsOf(
      (await exportFile(admin, `admin/sellers/${store.id}`, '?lang=en')).text,
    );
    expect(storeRows.map((r) => [r.product_name, r.status])).toEqual([
      ['Antibiotic X', 'active'],
      ['Vitamin E for dogs', 'paused'],
    ]);
    const resumed = await importRows(admin, `admin/sellers/${store.id}`, [
      row({ offer_id: storeVitaminE.id, status: 'active', on_hand: '20', stock_seen: '20' }),
    ]);
    expect(resumed.body).toMatchObject({ updated: 1 });
    expect(
      (await request(server()).get(`/v1/admin/offers/${storeVitaminE.id}`).set(bearer(ops))).body,
    ).toMatchObject({ status: 'active', stock: { onHand: 20, averageCost: '13.50' } });
    expect((await importRows(ops, `admin/sellers/${store.id}`, [])).status).toBe(403);
  });
});
