import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { formatPrice, Money } from '@vet/money';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { ClaimClosing } from '../../src/modules/claims/application/claim-closing.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { NOTIFIED_EVENTS } from '../../src/modules/notifications/domain/triggers.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
import { OBJECT_STORAGE } from '../../src/shared/storage/object-storage.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface Versioned {
  id: string;
  version: number;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: { code: string; pointer?: string; params?: Record<string, unknown> }[];
}

interface ClaimBody {
  id: string;
  number: string;
  status: string;
  kind: string;
  quantity: number;
  description: string;
  descriptionLanguage: string;
  organizationName: string;
  sellerId: string;
  sellerName: string;
  orderId: string;
  orderNumber: string;
  orderLineId: string;
  line: { productName: string | null; quantity: number } | null;
  unitPrice: string;
  resolution: string | null;
  refundAmount: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  disputeReason: string | null;
  answerBy: string;
  disputeBy: string | null;
  closedAt: string | null;
  version: number;
}

interface DetailBody {
  claim: ClaimBody;
  refundCeiling: string;
  photos: { id: string; contentType: string; sizeBytes: number }[];
  history: {
    fromStatus: string | null;
    toStatus: string;
    actorKind: string;
    resolution: string | null;
    refundAmount: string | null;
    note: string | null;
  }[];
  actions: string[];
}

interface PageBody {
  items: ClaimBody[];
  nextCursor: string | null;
}

interface OrderLineBody {
  id: string;
  productId: string;
  quantity: number;
}

interface OutboxRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  actor: DomainEvent['actor'];
  request_context: DomainEvent['requestContext'];
  occurred_at: Date;
}

interface MessageRow {
  user_id: string;
  template_key: string;
  status: string;
  subject: string | null;
  body: string | null;
  language_code: string;
}

const OUTBOX_COLUMNS =
  'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, request_context, occurred_at';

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
  name: 'Delta Vet',
  legalName: 'Delta Veterinary Trading',
  commercialRegisterNumber: '654321',
  taxNumber: '987123654',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '3 Corniche Road',
};

const photoKey = () => `claim-photos/2027/01/${randomUUID()}.jpg`;

describe('claims: defective or expired packs, the store answers, staff decide', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  /** The keys the fake bucket holds. */
  const uploads = new Set<string>();
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let clinicMember: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let farmOwner: SessionBody;
  let nile: Versioned;
  let delta: Versioned;
  let clinic: { id: string };
  let farm: { id: string };
  /** Delivered: 10 packs of amoxicillin and 4 of vitamin E. */
  let delivered: { id: string; number: string };
  let amoxiLine: OrderLineBody;
  let vitaminLine: OrderLineBody;
  /** The clinic's order from Delta, still `placed`. */
  let notDelivered: { id: string; number: string };
  /** The farm's delivered order from Nile. */
  let farmDelivered: { id: string; number: string };
  /** Claim 1001: 2 expired packs of amoxicillin, which staff decide. */
  let first: DetailBody;
  /** Events each consumer was handed, as the worker would hand them once. */
  const handed = new Map<string, Set<string>>();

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

  async function signUp(
    identifier: string,
    options: { staffRole?: string; language?: string } = {},
  ): Promise<SessionBody> {
    expect(
      (await request(server()).post('/v1/auth/sign-up').send({ identifier, password })).status,
    ).toBe(202);
    let session = await signIn(identifier);
    if (options.staffRole !== undefined) {
      await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
        session.user.id,
        options.staffRole,
      ]);
      session = await signIn(identifier);
    }
    if (options.language !== undefined) {
      const changed = await request(server())
        .patch('/v1/me')
        .set(bearer(session))
        .send({ preferredLanguage: options.language });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    }
    return session;
  }

  const toEvent = (row: OutboxRow): DomainEvent => ({
    id: row.id,
    type: row.event_type,
    schemaVersion: row.schema_version,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    sequenceNumber: Number(row.sequence_number),
    payload: row.payload,
    actor: row.actor,
    requestContext: row.request_context,
    occurredAt: row.occurred_at.toISOString(),
  });

  /** Hands every claim event the consumer has not seen yet to it, oldest first; answers them. */
  async function deliver(consumer: string, types: readonly string[]): Promise<DomainEvent[]> {
    const seen = handed.get(consumer) ?? new Set<string>();
    handed.set(consumer, seen);
    const events: DomainEvent[] = [];
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from claims.outbox_events where event_type = any($1) order by occurred_at, sequence_number`,
      [types],
    );
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      const event = toEvent(row);
      await app.get(EventConsumers).process(consumer, {
        id: deliveryJobId(event.id, consumer),
        data: event,
      } as unknown as Job);
      seen.add(row.id);
      events.push(event);
    }
    return events;
  }

  async function adminSeller(id: string): Promise<Versioned> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned;
  }

  async function openStore(
    owner: SessionBody,
    application: Record<string, unknown>,
  ): Promise<Versioned> {
    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(application);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const id = (applied.body as Versioned).id;
    const zoned = await request(server())
      .put(`/v1/admin/sellers/${id}/delivery-zones`)
      .set(bearer(admin))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'self', fee: '0' }],
        version: (await adminSeller(id)).version,
      });
    expect(zoned.status, JSON.stringify(zoned.body)).toBe(200);
    const approved = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (await adminSeller(id)).version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number`,
      [id],
    );
    for (const row of rows) {
      await app.get(OnSellerChanged).handle(toEvent(row));
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(toEvent(row));
      }
    }
    return approved.body as Versioned;
  }

  async function publishedProduct(categoryId: string, name: string): Promise<Versioned> {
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
    const product = created.body as Versioned;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as Versioned;
  }

  async function offer(
    sellerId: string,
    who: SessionBody,
    body: Record<string, unknown>,
  ): Promise<Versioned> {
    const response = await request(server())
      .post(`/v1/sellers/${sellerId}/offers`)
      .set(bearer(who))
      .send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Versioned;
  }

  /** Checks the organization's cart out with cash on delivery; answers the one store's order. */
  async function placeOrder(
    who: SessionBody,
    organizationId: string,
    addressId: string,
    lines: { offerId: string; quantity: number }[],
    sellerId: string,
  ): Promise<{ id: string; number: string }> {
    for (const line of lines) {
      const added = await request(server())
        .post(`/v1/organizations/${organizationId}/cart/items`)
        .set(bearer(who))
        .send(line);
      expect(added.status, JSON.stringify(added.body)).toBe(200);
    }
    const response = await request(server())
      .post(`/v1/organizations/${organizationId}/checkout`)
      .set(bearer(who))
      .set('Idempotency-Key', randomUUID())
      .send({ addressId, payments: [{ sellerId, method: 'cod' }] });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const [order] = (response.body as { orders: { id: string; number: string }[] }).orders;
    if (order === undefined) throw new Error('no order');
    return order;
  }

  /** Accepts, ships and delivers an order as its store's owner. */
  async function deliverOrder(sellerId: string, owner: SessionBody, orderId: string) {
    for (const step of ['accept', 'ship', 'deliver']) {
      const current = await request(server())
        .get(`/v1/sellers/${sellerId}/orders/${orderId}`)
        .set(bearer(owner));
      const moved = await request(server())
        .post(`/v1/sellers/${sellerId}/orders/${orderId}/${step}`)
        .set(bearer(owner))
        .send({ version: (current.body as Versioned).version });
      expect(moved.status, `${step}: ${JSON.stringify(moved.body)}`).toBe(200);
    }
  }

  async function address(who: SessionBody, organizationId: string): Promise<{ id: string }> {
    const response = await request(server())
      .post(`/v1/organizations/${organizationId}/addresses`)
      .set(bearer(who))
      .send({
        regionCode: 'EG-C',
        city: 'القاهرة',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '01012345678',
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { id: string };
  }

  /** Puts photos in the fake bucket and answers their keys. */
  function photos(count: number): string[] {
    const keys = Array.from({ length: count }, photoKey);
    for (const key of keys) uploads.add(key);
    return keys;
  }

  const openClaim = (
    body: Record<string, unknown>,
    who = clinicMember,
    orderId = delivered.id,
    organizationId = clinic.id,
  ) =>
    request(server())
      .post(`/v1/organizations/${organizationId}/orders/${orderId}/claims`)
      .set(bearer(who))
      .send(body);

  async function opened(body: Record<string, unknown>, who = clinicMember): Promise<DetailBody> {
    const response = await openClaim(body, who);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as DetailBody;
  }

  async function buyerClaim(claimId: string, query = ''): Promise<DetailBody> {
    const response = await request(server())
      .get(`/v1/organizations/${clinic.id}/claims/${claimId}${query}`)
      .set(bearer(clinicOwner));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as DetailBody;
  }

  const buyerStep = (claimId: string, action: string, body: Record<string, unknown>) =>
    request(server())
      .post(`/v1/organizations/${clinic.id}/claims/${claimId}/${action}`)
      .set(bearer(clinicOwner))
      .send(body);

  const resolve = (claimId: string, body: Record<string, unknown>, who = nileOwner) =>
    request(server())
      .post(`/v1/sellers/${nile.id}/claims/${claimId}/resolve`)
      .set(bearer(who))
      .send(body);

  const decide = (claimId: string, body: Record<string, unknown>, who = ops) =>
    request(server()).post(`/v1/admin/claims/${claimId}/decide`).set(bearer(who)).send(body);

  const claimEvents = (claimId: string) =>
    master<{ event_type: string; sequence_number: string; payload: Record<string, unknown> }>(
      'select event_type, sequence_number, payload from claims.outbox_events where aggregate_id = $1 order by sequence_number, event_type',
      [claimId],
    );

  const messagesOf = (eventId: string | undefined) =>
    master<MessageRow>(
      "select user_id, template_key, status, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email' order by language_code, user_id",
      [eventId],
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) =>
          Promise.resolve(
            uploads.has(key) ? { contentType: 'image/jpeg', sizeBytes: 4096 } : undefined,
          ),
        read: () => Promise.resolve(undefined),
        write: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        signedDownloadUrl: (key: string) =>
          Promise.resolve({
            url: `https://files.test/${key}`,
            expiresAt: new Date('2027-01-01T00:05:00Z'),
          }),
        createUploadPolicy: () => Promise.reject(new Error('not in this test')),
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@claims-test.eg', { staffRole: 'admin' });
    ops = await signUp('ops@claims-test.eg', { staffRole: 'ops' });
    clinicOwner = await signUp('clinic@claims-test.eg');
    clinicMember = await signUp('vet@claims-test.eg', { language: 'en' });
    nileOwner = await signUp('nile@claims-test.eg');
    deltaOwner = await signUp('delta@claims-test.eg');
    farmOwner = await signUp('farm@claims-test.eg');

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const category = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: 'أدوية' }, en: { name: 'Medicines' } } });
    expect(category.status, JSON.stringify(category.body)).toBe(201);
    const medicines = category.body as { id: string };
    const amoxi = await publishedProduct(medicines.id, 'Amoxicillin');
    const vitamin = await publishedProduct(medicines.id, 'Vitamin E');

    nile = await openStore(nileOwner, nileApplication);
    delta = await openStore(deltaOwner, deltaApplication);
    const nileAmoxi = await offer(nile.id, nileOwner, {
      productId: amoxi.id,
      unitPrice: '120',
      onHand: 100,
    });
    const nileVitamin = await offer(nile.id, nileOwner, {
      productId: vitamin.id,
      unitPrice: '50',
      onHand: 100,
    });
    const deltaVitamin = await offer(delta.id, deltaOwner, {
      productId: vitamin.id,
      unitPrice: '55',
      onHand: 100,
    });

    const createdClinic = await request(server())
      .post('/v1/organizations')
      .set(bearer(clinicOwner))
      .send({ name: 'عيادة الأمل', buyerType: 'clinic', taxNumber: '987654321' });
    expect(createdClinic.status, JSON.stringify(createdClinic.body)).toBe(201);
    clinic = createdClinic.body as { id: string };
    await master(
      "insert into organizations.members (organization_id, user_id, role) values ($1, $2, 'member')",
      [clinic.id, clinicMember.user.id],
    );
    const clinicAddress = await address(clinicOwner, clinic.id);
    const createdFarm = await request(server())
      .post('/v1/organizations')
      .set(bearer(farmOwner))
      .send({ name: 'مزرعة النيل', buyerType: 'farm' });
    expect(createdFarm.status, JSON.stringify(createdFarm.body)).toBe(201);
    farm = createdFarm.body as { id: string };
    const farmAddress = await address(farmOwner, farm.id);

    delivered = await placeOrder(
      clinicOwner,
      clinic.id,
      clinicAddress.id,
      [
        { offerId: nileAmoxi.id, quantity: 10 },
        { offerId: nileVitamin.id, quantity: 4 },
      ],
      nile.id,
    );
    await deliverOrder(nile.id, nileOwner, delivered.id);
    const order = await request(server())
      .get(`/v1/organizations/${clinic.id}/orders/${delivered.id}`)
      .set(bearer(clinicOwner));
    expect(order.status).toBe(200);
    const lines = (order.body as { lines: OrderLineBody[] }).lines;
    const findLine = (productId: string) => {
      const line = lines.find((candidate) => candidate.productId === productId);
      if (line === undefined) throw new Error(`no line for ${productId}`);
      return line;
    };
    amoxiLine = findLine(amoxi.id);
    vitaminLine = findLine(vitamin.id);

    // Orders the claims are refused on: one not delivered, one of another store, one of the farm.
    const placed = await placeOrder(
      clinicOwner,
      clinic.id,
      clinicAddress.id,
      [{ offerId: deltaVitamin.id, quantity: 2 }],
      delta.id,
    );
    const farmOrder = await placeOrder(
      farmOwner,
      farm.id,
      farmAddress.id,
      [{ offerId: nileVitamin.id, quantity: 1 }],
      nile.id,
    );
    await deliverOrder(nile.id, nileOwner, farmOrder.id);
    notDelivered = placed;
    farmDelivered = farmOrder;
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('opens a claim on a delivered line with photos, and refuses what it cannot claim', async () => {
    const [kept, missing] = photos(2);
    uploads.delete(String(missing));
    const absent = await openClaim({
      orderLineId: amoxiLine.id,
      kind: 'expired',
      quantity: 2,
      description: 'Expired',
      photos: [kept, missing],
    });
    expect(absent.status).toBe(422);
    expect((absent.body as ProblemBody).errors).toEqual([
      expect.objectContaining({ pointer: '/photos/1', code: 'claims.photo_upload_missing' }),
    ]);

    const tooMany = await openClaim({
      orderLineId: amoxiLine.id,
      kind: 'expired',
      quantity: 11,
      description: 'Expired',
      photos: photos(1),
    });
    expect(tooMany.status).toBe(422);
    expect((tooMany.body as ProblemBody).errors).toEqual([
      expect.objectContaining({
        pointer: '/quantity',
        code: 'claims.quantity_too_large',
        params: { available: 10 },
      }),
    ]);
    const unknownLine = await openClaim({
      orderLineId: randomUUID(),
      kind: 'expired',
      quantity: 1,
      description: 'Expired',
      photos: photos(1),
    });
    expect(unknownLine.status).toBe(422);
    expect((unknownLine.body as ProblemBody).errors?.[0]?.code).toBe('claims.unknown_line');
    const noPhoto = await openClaim({
      orderLineId: amoxiLine.id,
      kind: 'expired',
      quantity: 1,
      description: 'Expired',
      photos: [],
    });
    expect(noPhoto.status).toBe(422);
    const notYet = await openClaim(
      {
        orderLineId: amoxiLine.id,
        kind: 'expired',
        quantity: 1,
        description: 'x',
        photos: photos(1),
      },
      clinicOwner,
      notDelivered.id,
    );
    expect(notYet.status).toBe(409);
    expect(notYet.body as ProblemBody).toMatchObject({
      code: 'claims.order_not_delivered',
      params: { status: 'placed' },
    });
    // Another organization's order is not found, and so is a claim by a stranger.
    expect(
      (
        await openClaim(
          {
            orderLineId: amoxiLine.id,
            kind: 'expired',
            quantity: 1,
            description: 'x',
            photos: photos(1),
          },
          clinicOwner,
          farmDelivered.id,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await openClaim(
          {
            orderLineId: amoxiLine.id,
            kind: 'expired',
            quantity: 1,
            description: 'x',
            photos: photos(1),
          },
          farmOwner,
        )
      ).status,
    ).toBe(404);

    const keys = photos(2);
    first = await opened({
      orderLineId: amoxiLine.id,
      kind: 'expired',
      quantity: 2,
      description: 'العبوتان منتهيتا الصلاحية عند الاستلام',
      photos: [...keys, keys[0]],
    });
    expect(first.claim).toMatchObject({
      number: '1001',
      status: 'open',
      kind: 'expired',
      quantity: 2,
      descriptionLanguage: 'ar',
      organizationName: 'عيادة الأمل',
      sellerName: 'Nile Vet Supplies',
      orderNumber: delivered.number,
      unitPrice: '120.00',
      line: { productName: 'Amoxicillin بالعربية', quantity: 10 },
      resolution: null,
      version: 1,
    });
    expect(first.refundCeiling).toBe('240.00');
    expect(first.photos).toHaveLength(2);
    expect(first.actions).toEqual(['withdraw']);
    expect(first.history).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: 'open', actorKind: 'buyer' }),
    ]);
    const answerBy = new Date(first.claim.answerBy).getTime() - Date.now();
    expect(answerBy).toBeGreaterThan(3 * 24 * 3600 * 1000 - 60_000);
    expect((await buyerClaim(first.claim.id, '?lang=en')).claim.line?.productName).toBe(
      'Amoxicillin',
    );

    // One claim per line at a time, and a photo belongs to one claim.
    const again = await openClaim({
      orderLineId: amoxiLine.id,
      kind: 'defective',
      quantity: 1,
      description: 'Broken',
      photos: photos(1),
    });
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('claims.claim_in_progress');
    const reused = await openClaim({
      orderLineId: vitaminLine.id,
      kind: 'defective',
      quantity: 1,
      description: 'Broken',
      photos: [keys[1]],
    });
    expect(reused.status).toBe(409);
    expect((reused.body as ProblemBody).code).toBe('claims.photo_already_attached');

    // Photos are read through signed links, by either side and staff only.
    const photoId = first.photos[0]?.id;
    const link = await request(server())
      .get(`/v1/sellers/${nile.id}/claims/${first.claim.id}/photos/${String(photoId)}/file-url`)
      .set(bearer(nileOwner));
    expect(link.status, JSON.stringify(link.body)).toBe(200);
    expect((link.body as { url: string }).url).toBe(`https://files.test/${String(keys[0])}`);
    expect(
      (
        await request(server())
          .get(
            `/v1/sellers/${delta.id}/claims/${first.claim.id}/photos/${String(photoId)}/file-url`,
          )
          .set(bearer(deltaOwner))
      ).status,
    ).toBe(404);
    expect(
      (
        await request(server())
          .get(
            `/v1/organizations/${clinic.id}/claims/${first.claim.id}/photos/${randomUUID()}/file-url`,
          )
          .set(bearer(clinicOwner))
      ).status,
    ).toBe(404);

    // The store's team hears of it, in each person's language, with the product's name.
    const events = await deliver('notifications', NOTIFIED_EVENTS);
    const openedEvent = events.find((event) => event.type === 'claims.ClaimOpened');
    expect(openedEvent?.payload).toMatchObject({
      claimId: first.claim.id,
      number: '1001',
      orderNumber: delivered.number,
      openedBy: clinicMember.user.id,
      sellerId: nile.id,
      kind: 'expired',
      quantity: 2,
    });
    const toStore = await messagesOf(openedEvent?.id);
    expect(toStore).toEqual([
      expect.objectContaining({
        user_id: nileOwner.user.id,
        template_key: 'claim_opened',
        status: 'queued',
        subject: `شكوى رقم 1001 على الطلب ${delivered.number}`,
      }),
    ]);
    expect(toStore[0]?.body).toContain(
      `فتح المشتري عيادة الأمل الشكوى رقم 1001 على عبوتين من Amoxicillin بالعربية في الطلب ${delivered.number} لانتهاء صلاحيتها.`,
    );
  });

  it('lets the store answer, the buyer dispute and staff decide, recording every step', async () => {
    const list = await request(server())
      .get(`/v1/sellers/${nile.id}/claims?status=open`)
      .set(bearer(nileOwner));
    expect(list.status).toBe(200);
    expect((list.body as PageBody).items.map((claim) => claim.id)).toEqual([first.claim.id]);
    expect(
      (
        await request(server())
          .get(`/v1/sellers/${delta.id}/claims/${first.claim.id}`)
          .set(bearer(deltaOwner))
      ).status,
    ).toBe(404);

    const tooMuch = await resolve(first.claim.id, {
      version: 1,
      resolution: 'refund',
      refundAmount: '240.01',
    });
    expect(tooMuch.status).toBe(422);
    expect((tooMuch.body as ProblemBody).errors).toEqual([
      expect.objectContaining({
        pointer: '/refundAmount',
        code: 'claims.refund_too_large',
        params: { maximum: '240.00' },
      }),
    ]);
    const fraction = await resolve(first.claim.id, {
      version: 1,
      resolution: 'refund',
      refundAmount: '10.005',
    });
    expect((fraction.body as ProblemBody).errors?.[0]?.code).toBe('claims.invalid_amount');
    const noReason = await resolve(first.claim.id, { version: 1, resolution: 'rejected' });
    expect(noReason.status).toBe(422);
    expect((noReason.body as ProblemBody).errors?.[0]?.pointer).toBe('/note');
    const stray = await resolve(first.claim.id, {
      version: 1,
      resolution: 'replace',
      refundAmount: '10',
    });
    expect(stray.status).toBe(422);

    const rejected = await resolve(first.claim.id, {
      version: 1,
      resolution: 'rejected',
      note: 'The packs were stored in the sun after delivery',
    });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    const answered = rejected.body as DetailBody;
    expect(answered.claim).toMatchObject({
      status: 'resolved',
      resolution: 'rejected',
      refundAmount: null,
      resolutionNote: 'The packs were stored in the sun after delivery',
      resolvedBy: 'seller',
      version: 2,
    });
    expect(answered.actions).toEqual(['resolve']);
    expect((await buyerClaim(first.claim.id)).actions).toEqual(['dispute']);

    const stale = await buyerStep(first.claim.id, 'dispute', { version: 1, reason: 'No' });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    const disputed = await buyerStep(first.claim.id, 'dispute', {
      version: 2,
      reason: 'They were expired when they arrived; see the dates in the photos',
    });
    expect(disputed.status, JSON.stringify(disputed.body)).toBe(200);
    expect((disputed.body as DetailBody).claim).toMatchObject({ status: 'disputed', version: 3 });

    const desk = await request(server()).get('/v1/admin/claims?status=disputed').set(bearer(ops));
    expect(desk.status).toBe(200);
    expect((desk.body as PageBody).items.map((claim) => claim.id)).toEqual([first.claim.id]);
    expect((await request(server()).get('/v1/admin/claims').set(bearer(clinicOwner))).status).toBe(
      403,
    );
    expect((await decide(first.claim.id, { version: 3, resolution: 'replace' })).status).toBe(422);

    const decided = await decide(first.claim.id, {
      version: 3,
      resolution: 'refund',
      refundAmount: '240',
      note: 'The photos show both packs expired on delivery',
    });
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    const final = decided.body as DetailBody;
    expect(final.claim).toMatchObject({
      status: 'closed',
      resolution: 'refund',
      refundAmount: '240.00',
      resolvedBy: 'staff',
      version: 4,
    });
    expect(final.actions).toEqual([]);
    expect(final.history.map((step) => [step.toStatus, step.actorKind, step.resolution])).toEqual([
      ['open', 'buyer', null],
      ['resolved', 'seller', 'rejected'],
      ['disputed', 'buyer', null],
      ['closed', 'staff', 'refund'],
    ]);
    expect(final.history[3]?.refundAmount).toBe('240.00');

    // Nothing moves a claim once it is over.
    const late = await buyerStep(first.claim.id, 'dispute', { version: 4, reason: 'More' });
    expect(late.status).toBe(409);
    expect(late.body as ProblemBody).toMatchObject({
      code: 'claims.claim_not_open',
      params: { status: 'closed' },
    });
    expect((await resolve(first.claim.id, { version: 4, resolution: 'replace' })).status).toBe(409);

    const events = await claimEvents(first.claim.id);
    expect(events.map((event) => [event.event_type, event.sequence_number])).toEqual([
      ['claims.ClaimOpened', '1'],
      ['claims.AuditRecorded', '2'],
      ['claims.ClaimResolved', '2'],
      ['claims.AuditRecorded', '3'],
      ['claims.ClaimDisputed', '3'],
      ['claims.AuditRecorded', '4'],
      ['claims.ClaimClosed', '4'],
    ]);
    expect(events[6]?.payload).toMatchObject({
      resolution: 'refund',
      refundAmount: '240.00',
      decidedBy: 'staff',
      sellerIsPlatform: false,
      orderLineId: amoxiLine.id,
    });
    expect(typeof events[6]?.payload.commissionPercent).toBe('string');
    expect(events[5]?.payload).toMatchObject({
      action: 'claim.decided',
      entityType: 'claims.claim',
      before: { status: 'disputed', resolution: 'rejected', refundAmount: null },
      after: { status: 'closed', resolution: 'refund', refundAmount: '240.00' },
    });

    // The buyer hears the store's answer (the member who opened it and the owners); both sides
    // hear staff's decision.
    const told = await deliver('notifications', NOTIFIED_EVENTS);
    const resolvedEvent = told.find((event) => event.type === 'claims.ClaimResolved');
    const toBuyer = await messagesOf(resolvedEvent?.id);
    expect(toBuyer.map((row) => [row.user_id, row.language_code])).toEqual([
      [clinicOwner.user.id, 'ar'],
      [clinicMember.user.id, 'en'],
    ]);
    expect(toBuyer[1]).toMatchObject({
      template_key: 'claim_resolved',
      subject: 'Nile Vet Supplies answered claim 1001',
    });
    expect(toBuyer[1]?.body).toContain(
      'the claim is rejected. Reason: The packs were stored in the sun after delivery',
    );
    const disputedEvent = told.find((event) => event.type === 'claims.ClaimDisputed');
    expect((await messagesOf(disputedEvent?.id)).map((row) => row.user_id)).toEqual([
      nileOwner.user.id,
    ]);
    const closedEvent = told.find((event) => event.type === 'claims.ClaimClosed');
    const decision = await messagesOf(closedEvent?.id);
    expect(decision.map((row) => row.user_id).sort()).toEqual(
      [clinicOwner.user.id, clinicMember.user.id, nileOwner.user.id].sort(),
    );
    const inEnglish = decision.find((row) => row.language_code === 'en');
    expect(inEnglish?.body).toBe(
      `The platform's staff decided claim 1001 on Amoxicillin (order ${delivered.number}): the store refunds ${formatPrice(Money.of('240.00'), 'en')}. Reason: The photos show both packs expired on delivery This decision is final.`,
    );

    // The line's other packs can still be claimed.
    const more = await openClaim({
      orderLineId: amoxiLine.id,
      kind: 'defective',
      quantity: 9,
      description: 'Broken seals',
      photos: photos(1),
    });
    expect(more.status).toBe(422);
    expect((more.body as ProblemBody).errors?.[0]?.params).toEqual({ available: 8 });
  });

  it('withdraws an open claim, and lets an answer stand once its dispute time passed', async () => {
    const withdrawn = await opened({
      orderLineId: vitaminLine.id,
      kind: 'defective',
      quantity: 1,
      description: 'Cracked bottle',
      photos: photos(1),
    });
    expect(withdrawn.claim.descriptionLanguage).toBe('en');
    const tooEarly = await buyerStep(withdrawn.claim.id, 'dispute', { version: 1, reason: 'Hi' });
    expect(tooEarly.status).toBe(409);
    expect(tooEarly.body as ProblemBody).toMatchObject({
      code: 'claims.answer_window_open',
      params: { days: 3 },
    });
    const back = await buyerStep(withdrawn.claim.id, 'withdraw', { version: 1 });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect((back.body as DetailBody).claim.status).toBe('withdrawn');
    const events = await deliver('notifications', NOTIFIED_EVENTS);
    const withdrawnEvent = events.find((event) => event.type === 'claims.ClaimWithdrawn');
    expect((await messagesOf(withdrawnEvent?.id))[0]?.template_key).toBe('claim_withdrawn');

    // A withdrawn claim frees its packs; the store answers the next one and it stands.
    const replaced = await opened({
      orderLineId: vitaminLine.id,
      kind: 'defective',
      quantity: 4,
      description: 'Cracked bottles',
      photos: photos(1),
    });
    const answered = await resolve(replaced.claim.id, {
      version: 1,
      resolution: 'replace',
      note: 'New bottles go out tomorrow',
    });
    expect(answered.status, JSON.stringify(answered.body)).toBe(200);
    await master(
      "update claims.claims set dispute_by = now() - interval '1 minute' where id = $1",
      [replaced.claim.id],
    );
    const standing = await buyerClaim(replaced.claim.id);
    expect(standing.claim.status).toBe('closed');
    expect(standing.actions).toEqual([]);
    const tooLate = await buyerStep(replaced.claim.id, 'dispute', {
      version: standing.claim.version,
      reason: 'Still waiting',
    });
    expect(tooLate.status).toBe(409);
    expect(tooLate.body as ProblemBody).toMatchObject({
      code: 'claims.dispute_window_closed',
      params: { days: 7 },
    });
    const closedList = await request(server())
      .get(`/v1/organizations/${clinic.id}/claims?status=closed`)
      .set(bearer(clinicOwner));
    expect((closedList.body as PageBody).items.map((claim) => claim.id)).toContain(
      replaced.claim.id,
    );
    expect(await app.get(ClaimClosing).closeStanding()).toBe(1);
    expect(await app.get(ClaimClosing).closeStanding()).toBe(0);
    const closed = await buyerClaim(replaced.claim.id);
    expect(closed.claim).toMatchObject({ status: 'closed', resolution: 'replace', version: 3 });
    expect(closed.history.at(-1)).toMatchObject({
      fromStatus: 'resolved',
      toStatus: 'closed',
      actorKind: 'system',
    });
    const closedEvents = await claimEvents(replaced.claim.id);
    expect(closedEvents.at(-1)).toMatchObject({
      event_type: 'claims.ClaimClosed',
      payload: { decidedBy: 'seller', resolution: 'replace' },
    });
    // An answer that stood sends nothing more.
    const later = await deliver('notifications', NOTIFIED_EVENTS);
    const standEvent = later.find((event) => event.type === 'claims.ClaimClosed');
    expect(standEvent).toBeDefined();
    expect(await messagesOf(standEvent?.id)).toEqual([]);
  });

  it('lets the buyer ask staff once the store let its days pass, and closes the window after it', async () => {
    const waiting = await opened({
      orderLineId: amoxiLine.id,
      kind: 'defective',
      quantity: 1,
      description: 'Broken seal',
      photos: photos(1),
    });
    await master(
      "update claims.claims set created_at = now() - interval '4 days', answer_by = now() - interval '1 minute' where id = $1",
      [waiting.claim.id],
    );
    const unanswered = await request(server())
      .get('/v1/admin/claims?unanswered=true')
      .set(bearer(ops));
    expect((unanswered.body as PageBody).items.map((claim) => claim.id)).toEqual([
      waiting.claim.id,
    ]);
    const asked = await buyerStep(waiting.claim.id, 'dispute', {
      version: 1,
      reason: 'The store has not answered',
    });
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    expect((asked.body as DetailBody).claim.status).toBe('disputed');

    // Past the claim window from the delivery, nothing more can be claimed.
    await master(
      "update orders.status_changes set created_at = now() - interval '8 days' where order_id = $1 and to_status = 'delivered'",
      [delivered.id],
    );
    const late = await openClaim({
      orderLineId: vitaminLine.id,
      kind: 'expired',
      quantity: 1,
      description: 'Expired',
      photos: photos(1),
    });
    expect(late.status).toBe(409);
    expect(late.body as ProblemBody).toMatchObject({
      code: 'claims.claim_window_closed',
      params: { days: 7 },
    });
  });
});
