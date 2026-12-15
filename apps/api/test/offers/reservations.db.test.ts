import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { DomainError } from '@vet/contracts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { StockReservations } from '../../src/modules/offers/index.js';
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
}

interface ProductBody {
  id: string;
  version: number;
}

interface OfferBody {
  id: string;
  stock: { onHand: number; reserved: number; available: number; lowStockThreshold: number };
}

interface EventRow {
  event_type: string;
  sequence_number: string;
  payload: { available?: number; inStock?: boolean };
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

describe('stock reservations: holds in offer order, the last pack, and the steps that move them', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let nileOwner: SessionBody;
  let nile: SellerBody;
  let amoxi: OfferBody;
  let vitamin: OfferBody;
  let reservations: StockReservations;
  const orderA = randomUUID();
  const orderB = randomUUID();
  const orderC = randomUUID();
  let winner: string;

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

  async function publishedProduct(categoryId: string, name: string): Promise<ProductBody> {
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId,
        packQuantity: 100,
        packUnitCode: 'ml',
        translations: {
          ar: { name: `${name} بالعربية`, description: 'وصف المنتج.' },
          en: { name, description: `${name}, described.` },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as ProductBody;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as ProductBody;
  }

  async function offer(body: Record<string, unknown>): Promise<OfferBody> {
    const response = await request(server())
      .post(`/v1/sellers/${nile.id}/offers`)
      .set(bearer(nileOwner))
      .send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as OfferBody;
  }

  async function stockOf(offerId: string): Promise<OfferBody['stock']> {
    const response = await request(server())
      .get(`/v1/sellers/${nile.id}/offers/${offerId}`)
      .set(bearer(nileOwner));
    expect(response.status).toBe(200);
    return (response.body as OfferBody).stock;
  }

  const eventsOf = (offerId: string): Promise<EventRow[]> =>
    master<EventRow>(
      'select event_type, sequence_number, payload from offers.outbox_events where aggregate_id = $1::uuid order by sequence_number',
      [offerId],
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    reservations = app.get(StockReservations);
    admin = await signUp('admin@reservations-test.eg', 'admin');
    nileOwner = await signUp('nile@reservations-test.eg');

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const category = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: 'أدوية' }, en: { name: 'Medicines' } } });
    expect(category.status, JSON.stringify(category.body)).toBe(201);
    const medicines = category.body as TermBody;
    const amoxiProduct = await publishedProduct(medicines.id, 'Amoxicillin');
    const vitaminProduct = await publishedProduct(medicines.id, 'Vitamin E');

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    nile = await approve((applied.body as SellerBody).id);

    amoxi = await offer({
      productId: amoxiProduct.id,
      unitPrice: '120',
      onHand: 3,
      lowStockThreshold: 2,
    });
    vitamin = await offer({ productId: vitaminProduct.id, unitPrice: '50', onHand: 5 });
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('holds packs for an order line and publishes the new count, with StockLow at the threshold', async () => {
    const before = await eventsOf(amoxi.id);
    const held = await reservations.reserve({
      orderId: orderA,
      items: [{ orderLineId: randomUUID(), offerId: amoxi.id, quantity: 2 }],
    });
    expect(held).toHaveLength(1);
    expect(held[0]).toMatchObject({
      offerId: amoxi.id,
      orderId: orderA,
      quantity: 2,
      status: 'held',
    });

    expect(await stockOf(amoxi.id)).toMatchObject({ onHand: 3, reserved: 2, available: 1 });

    const after = (await eventsOf(amoxi.id)).slice(before.length);
    expect(after.map((event) => event.event_type)).toEqual([
      'offers.OfferChanged',
      'offers.StockLow',
    ]);
    expect(after[0]?.payload).toMatchObject({ available: 1, inStock: true });
  });

  it('gives the last pack to exactly one of two checkouts', async () => {
    const results = await Promise.allSettled([
      reservations.reserve({
        orderId: orderB,
        items: [{ orderLineId: randomUUID(), offerId: amoxi.id, quantity: 1 }],
      }),
      reservations.reserve({
        orderId: orderC,
        items: [{ orderLineId: randomUUID(), offerId: amoxi.id, quantity: 1 }],
      }),
    ]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    winner = fulfilled[0]?.status === 'fulfilled' ? (fulfilled[0].value[0]?.orderId ?? '') : '';
    expect([orderB, orderC]).toContain(winner);

    const error = rejected[0]?.status === 'rejected' ? (rejected[0].reason as unknown) : undefined;
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('offers.insufficient_stock');
    expect((error as DomainError).params).toEqual({ count: 1 });
    expect((error as DomainError).errors).toEqual([
      { pointer: '/items/0', code: 'offers.only_available', params: { available: 0 } },
    ]);

    expect(await stockOf(amoxi.id)).toMatchObject({ onHand: 3, reserved: 3, available: 0 });
  });

  it('holds nothing when one line of the request is short', async () => {
    await expect(
      reservations.reserve({
        orderId: randomUUID(),
        items: [
          { orderLineId: randomUUID(), offerId: vitamin.id, quantity: 2 },
          { orderLineId: randomUUID(), offerId: amoxi.id, quantity: 1 },
        ],
      }),
    ).rejects.toMatchObject({
      code: 'offers.insufficient_stock',
      errors: [{ pointer: '/items/1', code: 'offers.only_available', params: { available: 0 } }],
    });
    expect(await stockOf(vitamin.id)).toMatchObject({ onHand: 5, reserved: 0, available: 5 });
  });

  it('commits the held packs once the order ships, and a repeat changes nothing', async () => {
    const moved = await reservations.commit(orderA);
    expect(moved.map((row) => row.status)).toEqual(['committed']);
    expect(await stockOf(amoxi.id)).toMatchObject({ onHand: 1, reserved: 1, available: 0 });

    expect(await reservations.commit(orderA)).toEqual([]);
    expect(await stockOf(amoxi.id)).toMatchObject({ onHand: 1, reserved: 1, available: 0 });
  });

  it('releases the holds of a rejected or cancelled order', async () => {
    const moved = await reservations.release(winner);
    expect(moved.map((row) => row.status)).toEqual(['released']);
    expect(await stockOf(amoxi.id)).toMatchObject({ onHand: 1, reserved: 0, available: 1 });
    expect(await reservations.release(winner)).toEqual([]);
    expect(await reservations.commit(winner)).toEqual([]);
  });

  it('returns committed packs to the shelf when the delivery fails', async () => {
    const moved = await reservations.markReturned(orderA);
    expect(moved.map((row) => row.status)).toEqual(['returned']);
    expect(await stockOf(amoxi.id)).toMatchObject({ onHand: 3, reserved: 0, available: 3 });
    expect(await reservations.markReturned(orderA)).toEqual([]);
    expect((await reservations.listForOrder(orderA)).map((row) => row.status)).toEqual([
      'returned',
    ]);
  });
});
