import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { type Language, localeTag } from '@vet/i18n';
import { formatPrice, Money } from '@vet/money';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { NOTIFIED_EVENTS } from '../../src/modules/notifications/domain/triggers.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { QuoteExpiry } from '../../src/modules/quotes/application/quote-expiry.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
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

interface ProblemItem {
  code: string;
  pointer?: string;
  params?: Record<string, unknown>;
  itemId?: string;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: ProblemItem[];
}

interface ItemBody {
  id: string;
  position: number;
  productId: string;
  quantity: number;
  product: { name: string; language: string; slug: string; packQuantity: number | null } | null;
}

interface QuoteBody {
  id: string;
  requestId: string;
  sellerId: string;
  sellerName: string;
  status: string;
  revision: number;
  validUntil: string | null;
  deliveryFee: string | null;
  note: string | null;
  noteLanguage: string | null;
  reason: string | null;
  cancelledBecause: string | null;
  orderId: string | null;
  lines: {
    itemId: string;
    position: number;
    offerId: string;
    quantity: number;
    unitPrice: string;
    listUnitPrice: string;
    lineTotal: string;
  }[];
  totals: { linesTotal: string; deliveryFee: string; total: string } | null;
  nextActions: string[];
  paymentMethods: string[];
  version: number;
}

interface RequestBody {
  id: string;
  number: string;
  organizationId: string;
  organizationName: string;
  addressId: string;
  regionCode: string;
  note: string | null;
  noteLanguage: string | null;
  status: string;
  answerBy: string;
  closedAt: string | null;
  createdAt: string;
  items: ItemBody[];
  quotes: QuoteBody[];
  canCancel: boolean;
  version: number;
}

interface SellerQuoteBody extends QuoteBody {
  request: Record<string, unknown>;
  items: (ItemBody & {
    offer?: {
      offerId: string;
      unitPrice: string;
      listUnitPrice: string;
      tierMinQuantity: number | null;
      available: number;
      minOrderQuantity: number;
    } | null;
  })[];
  defaultDeliveryFee?: string | null;
}

interface AcceptedBody {
  quoteId: string;
  requestId: string;
  orderId: string;
  orderNumber: string;
  sellerId: string;
  paymentMethod: string;
  paymentId: string;
  instapayAddress: string | null;
  linesTotal: string;
  deliveryFee: string;
  totalDue: string;
  lineCount: number;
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
  channel: string;
  template_key: string;
  status: string;
  skip_reason: string | null;
  subject: string | null;
  body: string | null;
  language_code: string;
}

const OUTBOX_COLUMNS =
  'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, request_context, occurred_at';

const DAY = 24 * 60 * 60 * 1000;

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
  regionCode: 'EG-ALX',
  city: 'Alexandria',
  addressLine: '3 Corniche Road',
};

const price = (amount: string, language: Language) => formatPrice(Money.of(amount), language);

/** A Cairo day as the messages write it, "January 11, 2027" or "11 يناير 2027". */
const dayWords = (iso: string, language: Language) =>
  new Intl.DateTimeFormat(localeTag(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Cairo',
  }).format(new Date(iso));

const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

describe('quotes: requests to stores, answers, acceptance into an order, expiry', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let clinicMember: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let farmOwner: SessionBody;
  let nile: Versioned;
  let delta: Versioned;
  let amoxi: Versioned;
  let vitamin: Versioned;
  let dewormer: Versioned;
  let nileAmoxi: Versioned;
  let nileDewormer: Versioned;
  let deltaAmoxi: Versioned;
  let clinic: { id: string };
  let farm: { id: string };
  let alexandria: { id: string };
  let aswan: { id: string };
  let farmAddress: { id: string };
  /** Request 1001: amoxicillin and dewormer, to Nile and Delta. */
  let first: RequestBody;
  let nileQuote: QuoteBody;
  let deltaQuote: QuoteBody;
  let accepted: AcceptedBody;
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

  /** Hands every event of the tables the consumer has not seen yet to it, oldest first; answers them. */
  async function deliver(
    consumer: string,
    tables: readonly string[],
    types: readonly string[],
  ): Promise<DomainEvent[]> {
    const seen = handed.get(consumer) ?? new Set<string>();
    handed.set(consumer, seen);
    const events: DomainEvent[] = [];
    for (const table of tables) {
      const rows = await master<OutboxRow>(
        `select ${OUTBOX_COLUMNS} from ${table} where event_type = any($1) order by occurred_at, sequence_number`,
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
    }
    return events;
  }

  /** Hands the seller's events to Commission (terms) and Offers (its copy of the seller), as the worker would. */
  async function deliverSellerEvents(sellerId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number`,
      [sellerId],
    );
    for (const row of rows) {
      await app.get(OnSellerChanged).handle(toEvent(row));
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(toEvent(row));
      }
    }
  }

  async function adminSeller(id: string): Promise<Versioned> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned;
  }

  async function openStore(
    owner: SessionBody,
    application: Record<string, unknown>,
    zones: { regionCode: string; mode: string; fee: string }[],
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
      .send({ zones, version: (await adminSeller(id)).version });
    expect(zoned.status, JSON.stringify(zoned.body)).toBe(200);
    const approved = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (await adminSeller(id)).version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    await deliverSellerEvents(id);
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

  async function address(
    who: SessionBody,
    organizationId: string,
    regionCode: string,
  ): Promise<{ id: string }> {
    const response = await request(server())
      .post(`/v1/organizations/${organizationId}/addresses`)
      .set(bearer(who))
      .send({
        regionCode,
        city: 'المدينة',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '01012345678',
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { id: string };
  }

  const ask = (who: SessionBody, body: Record<string, unknown>, organizationId = clinic.id) =>
    request(server())
      .post(`/v1/organizations/${organizationId}/quote-requests`)
      .set(bearer(who))
      .send(body);

  async function asked(who: SessionBody, body: Record<string, unknown>): Promise<RequestBody> {
    const response = await ask(who, { addressId: alexandria.id, ...body });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as RequestBody;
  }

  async function readRequest(requestId: string, query = ''): Promise<RequestBody> {
    const response = await request(server())
      .get(`/v1/organizations/${clinic.id}/quote-requests/${requestId}${query}`)
      .set(bearer(clinicOwner));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as RequestBody;
  }

  async function sellerQuote(
    sellerId: string,
    quoteId: string,
    who: SessionBody,
  ): Promise<SellerQuoteBody> {
    const response = await request(server())
      .get(`/v1/sellers/${sellerId}/quotes/${quoteId}`)
      .set(bearer(who));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerQuoteBody;
  }

  const step = (
    sellerId: string,
    quoteId: string,
    action: string,
    who: SessionBody,
    body: Record<string, unknown>,
  ) =>
    request(server())
      .post(`/v1/sellers/${sellerId}/quotes/${quoteId}/${action}`)
      .set(bearer(who))
      .send(body);

  async function submitted(
    sellerId: string,
    quoteId: string,
    who: SessionBody,
    body: Record<string, unknown>,
  ): Promise<SellerQuoteBody> {
    const current = await sellerQuote(sellerId, quoteId, who);
    const response = await step(sellerId, quoteId, 'submit', who, {
      version: current.version,
      ...body,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerQuoteBody;
  }

  const accept = (
    quoteId: string,
    key: string | undefined,
    body: Record<string, unknown>,
    who = clinicOwner,
  ) => {
    const call = request(server())
      .post(`/v1/organizations/${clinic.id}/quotes/${quoteId}/accept`)
      .set(bearer(who));
    return (key === undefined ? call : call.set('Idempotency-Key', key)).send(body);
  };

  const quoteOf = (body: RequestBody, sellerId: string): QuoteBody => {
    const found = body.quotes.find((quote) => quote.sellerId === sellerId);
    if (found === undefined) throw new Error(`no quote from ${sellerId}`);
    return found;
  };

  const itemOf = (body: RequestBody, productId: string): ItemBody => {
    const found = body.items.find((item) => item.productId === productId);
    if (found === undefined) throw new Error(`no item for ${productId}`);
    return found;
  };

  const quoteEvents = (quoteId: string) =>
    master<{ event_type: string; sequence_number: string; payload: Record<string, unknown> }>(
      'select event_type, sequence_number, payload from quotes.outbox_events where aggregate_id = $1 order by sequence_number',
      [quoteId],
    );

  async function setSwitch(key: string, enabled: boolean): Promise<void> {
    const response = await request(server())
      .put(`/v1/admin/features/${key}`)
      .set(bearer(admin))
      .send({ enabled });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@quotes-test.eg', { staffRole: 'admin' });
    ops = await signUp('ops@quotes-test.eg', { staffRole: 'ops' });
    clinicOwner = await signUp('clinic@quotes-test.eg');
    clinicMember = await signUp('vet@quotes-test.eg', { language: 'en' });
    nileOwner = await signUp('nile@quotes-test.eg');
    deltaOwner = await signUp('delta@quotes-test.eg');
    farmOwner = await signUp('farm@quotes-test.eg');

    const rate = await request(server())
      .post('/v1/admin/tax-rates')
      .set(bearer(admin))
      .send({ taxCategory: 'standard', vatPercent: '14', startsAt: '2026-01-01' });
    expect(rate.status, JSON.stringify(rate.body)).toBe(201);
    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const category = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: 'أدوية' }, en: { name: 'Medicines' } } });
    expect(category.status, JSON.stringify(category.body)).toBe(201);
    const medicines = category.body as { id: string };
    amoxi = await publishedProduct(medicines.id, 'Amoxicillin');
    vitamin = await publishedProduct(medicines.id, 'Vitamin E');
    dewormer = await publishedProduct(medicines.id, 'Dewormer');

    nile = await openStore(nileOwner, nileApplication, [
      { regionCode: 'EG-C', mode: 'self', fee: '0' },
      { regionCode: 'EG-ALX', mode: 'courier', fee: '45' },
    ]);
    delta = await openStore(deltaOwner, deltaApplication, [
      { regionCode: 'EG-ALX', mode: 'courier', fee: '30' },
    ]);
    const instapay = await request(server())
      .put(`/v1/sellers/${delta.id}/payment-methods/instapay`)
      .set(bearer(deltaOwner))
      .send({ address: 'delta.vet@instapay', version: 0 });
    expect(instapay.status, JSON.stringify(instapay.body)).toBe(200);

    nileAmoxi = await offer(nile.id, nileOwner, {
      productId: amoxi.id,
      unitPrice: '120',
      priceTiers: [{ minQuantity: 10, unitPrice: '110' }],
      onHand: 50,
    });
    nileDewormer = await offer(nile.id, nileOwner, {
      productId: dewormer.id,
      unitPrice: '30',
      minOrderQuantity: 3,
      onHand: 100,
    });
    deltaAmoxi = await offer(delta.id, deltaOwner, {
      productId: amoxi.id,
      unitPrice: '125',
      onHand: 200,
    });
    await offer(delta.id, deltaOwner, { productId: vitamin.id, unitPrice: '50', onHand: 10 });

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
    alexandria = await address(clinicOwner, clinic.id, 'EG-ALX');
    aswan = await address(clinicOwner, clinic.id, 'EG-ASN');
    const createdFarm = await request(server())
      .post('/v1/organizations')
      .set(bearer(farmOwner))
      .send({ name: 'مزرعة النيل', buyerType: 'farm' });
    expect(createdFarm.status, JSON.stringify(createdFarm.body)).toBe(201);
    farm = createdFarm.body as { id: string };
    farmAddress = await address(farmOwner, farm.id, 'EG-C');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('asks stores for a price: one quote per store, each told', async () => {
    first = await asked(clinicMember, {
      items: [
        { productId: amoxi.id, quantity: 40 },
        { productId: dewormer.id, quantity: 20 },
      ],
      sellerIds: [nile.id, delta.id],
      note: 'نحتاجها قبل نهاية الشهر',
    });
    expect(first).toMatchObject({
      number: '1001',
      organizationId: clinic.id,
      organizationName: 'عيادة الأمل',
      addressId: alexandria.id,
      regionCode: 'EG-ALX',
      note: 'نحتاجها قبل نهاية الشهر',
      noteLanguage: 'ar',
      status: 'open',
      closedAt: null,
      canCancel: true,
      version: 1,
    });
    const window = Date.parse(first.answerBy) - Date.parse(first.createdAt);
    expect(Math.abs(window - 7 * DAY)).toBeLessThan(60_000);
    expect(
      first.items.map((item) => [item.position, item.productId, item.quantity, item.product?.name]),
    ).toEqual([
      [1, amoxi.id, 40, 'Amoxicillin بالعربية'],
      [2, dewormer.id, 20, 'Dewormer بالعربية'],
    ]);
    expect(first.quotes).toHaveLength(2);
    nileQuote = quoteOf(first, nile.id);
    deltaQuote = quoteOf(first, delta.id);
    expect(nileQuote).toMatchObject({
      sellerName: 'Nile Vet Supplies',
      status: 'requested',
      revision: 0,
      validUntil: null,
      deliveryFee: null,
      lines: [],
      totals: null,
      nextActions: [],
      version: 1,
    });
    expect(deltaQuote).toMatchObject({ sellerName: 'Delta Vet', status: 'requested' });

    const events = await quoteEvents(nileQuote.id);
    expect(events).toEqual([
      {
        event_type: 'quotes.QuoteRequested',
        sequence_number: '1',
        payload: {
          quoteId: nileQuote.id,
          requestId: first.id,
          requestNumber: '1001',
          organizationId: clinic.id,
          requestedBy: clinicMember.user.id,
          sellerId: nile.id,
          sellerName: 'Nile Vet Supplies',
          status: 'requested',
          revision: 0,
          itemCount: 2,
          answerBy: first.answerBy,
        },
      },
    ]);
    expect((await quoteEvents(deltaQuote.id)).map((event) => event.event_type)).toEqual([
      'quotes.QuoteRequested',
    ]);

    const list = await request(server())
      .get(`/v1/organizations/${clinic.id}/quote-requests?lang=en`)
      .set(bearer(clinicOwner));
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    const page = list.body as { items: RequestBody[]; nextCursor: string | null };
    expect(page.items.map((item) => item.id)).toEqual([first.id]);
    expect(page.items[0]?.items[0]?.product).toMatchObject({ name: 'Amoxicillin', language: 'en' });
    expect(page.nextCursor).toBeNull();
    const stranger = await request(server())
      .get(`/v1/organizations/${clinic.id}/quote-requests/${first.id}`)
      .set(bearer(farmOwner));
    expect(stranger.status).toBe(404);
    const otherOrganization = await request(server())
      .get(`/v1/organizations/${farm.id}/quote-requests/${first.id}`)
      .set(bearer(farmOwner));
    expect(otherOrganization.status).toBe(404);
  });

  it('refuses a request it cannot send, naming every problem', async () => {
    const mixed = await ask(clinicOwner, {
      addressId: farmAddress.id,
      items: [
        { productId: amoxi.id, quantity: 5 },
        { productId: amoxi.id, quantity: 6 },
        { productId: randomUUID(), quantity: 1 },
      ],
      sellerIds: [nile.id, nile.id],
    });
    expect(mixed.status, JSON.stringify(mixed.body)).toBe(422);
    const problem = mixed.body as ProblemBody;
    expect(problem.code).toBe('common.validation_failed');
    expect(problem.errors?.map((item) => [item.pointer, item.code])).toEqual(
      expect.arrayContaining([
        ['/items/1/productId', 'quotes.duplicate_item'],
        ['/sellerIds/1', 'quotes.duplicate_seller'],
        ['/addressId', 'quotes.unknown_address'],
        ['/items/2/productId', 'quotes.unknown_product'],
      ]),
    );
    expect(problem.errors).toHaveLength(4);

    const farAway = await ask(clinicOwner, {
      addressId: aswan.id,
      items: [{ productId: amoxi.id, quantity: 5 }],
      sellerIds: [nile.id, delta.id],
    });
    expect(farAway.status).toBe(422);
    expect((farAway.body as ProblemBody).errors?.map((item) => [item.pointer, item.code])).toEqual([
      ['/sellerIds/0', 'quotes.seller_not_available'],
      ['/sellerIds/1', 'quotes.seller_not_available'],
    ]);

    const notSold = await ask(clinicOwner, {
      addressId: alexandria.id,
      items: [{ productId: dewormer.id, quantity: 5 }],
      sellerIds: [delta.id],
    });
    expect(notSold.status).toBe(422);
    expect((notSold.body as ProblemBody).errors?.map((item) => item.code)).toEqual([
      'quotes.seller_not_available',
    ]);
    const tooMany = await ask(clinicOwner, {
      addressId: alexandria.id,
      items: [{ productId: amoxi.id, quantity: 100_001 }],
      sellerIds: [nile.id],
    });
    expect(tooMany.status).toBe(422);
    expect(
      Number(
        (await master<{ n: string }>('select count(*) as n from quotes.quote_requests'))[0]?.n,
      ),
    ).toBe(1);
  });

  it("shows each store its own quote with the offers it can price it on, and no one else's", async () => {
    const list = await request(server())
      .get(`/v1/sellers/${nile.id}/quotes`)
      .set(bearer(nileOwner));
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    const page = list.body as { items: SellerQuoteBody[] };
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: nileQuote.id,
      status: 'requested',
      nextActions: ['submit', 'decline'],
      request: {
        id: first.id,
        number: '1001',
        organizationName: 'عيادة الأمل',
        regionCode: 'EG-ALX',
        note: 'نحتاجها قبل نهاية الشهر',
      },
    });
    expect(page.items[0]?.request).not.toHaveProperty('addressId');

    const nileView = await sellerQuote(nile.id, nileQuote.id, nileOwner);
    expect(nileView.defaultDeliveryFee).toBe('45.00');
    expect(nileView.items.map((item) => item.offer)).toEqual([
      {
        offerId: nileAmoxi.id,
        unitPrice: '110.00',
        listUnitPrice: '120.00',
        tierMinQuantity: 10,
        available: 50,
        minOrderQuantity: 1,
      },
      {
        offerId: nileDewormer.id,
        unitPrice: '30.00',
        listUnitPrice: '30.00',
        tierMinQuantity: null,
        available: 100,
        minOrderQuantity: 3,
      },
    ]);
    const deltaView = await sellerQuote(delta.id, deltaQuote.id, deltaOwner);
    expect(deltaView.defaultDeliveryFee).toBe('30.00');
    expect(deltaView.items.map((item) => item.offer?.offerId ?? null)).toEqual([
      deltaAmoxi.id,
      null,
    ]);

    const otherStore = await request(server())
      .get(`/v1/sellers/${delta.id}/quotes/${nileQuote.id}`)
      .set(bearer(deltaOwner));
    expect(otherStore.status).toBe(404);
    const notOnTeam = await request(server())
      .get(`/v1/sellers/${nile.id}/quotes/${nileQuote.id}`)
      .set(bearer(deltaOwner));
    expect(notOnTeam.status).toBe(404);
  });

  it('refuses prices the store cannot honour, naming every line', async () => {
    const amoxiItem = itemOf(first, amoxi.id);
    const dewormerItem = itemOf(first, dewormer.id);
    const response = await step(nile.id, nileQuote.id, 'submit', nileOwner, {
      version: nileQuote.version,
      validUntil: inDays(-1),
      deliveryFee: '12.345',
      lines: [
        { itemId: randomUUID(), offerId: nileAmoxi.id, unitPrice: '100' },
        { itemId: amoxiItem.id, offerId: deltaAmoxi.id, unitPrice: '100' },
        { itemId: dewormerItem.id, offerId: nileDewormer.id, unitPrice: '31' },
      ],
    });
    expect(response.status, JSON.stringify(response.body)).toBe(422);
    const problem = response.body as ProblemBody;
    expect(problem.code).toBe('common.validation_failed');
    expect(problem.errors?.map((item) => [item.pointer, item.code, item.params ?? null])).toEqual(
      expect.arrayContaining([
        ['/validUntil', 'quotes.invalid_validity', { maxDays: 30 }],
        ['/deliveryFee', 'quotes.invalid_amount', null],
        ['/lines/0/itemId', 'quotes.unknown_item', null],
        ['/lines/1/offerId', 'quotes.invalid_offer', null],
        ['/lines/2/unitPrice', 'quotes.price_above_list', { listPrice: '30.00' }],
      ]),
    );
    expect(problem.errors).toHaveLength(5);
    const tooLong = await step(nile.id, nileQuote.id, 'submit', nileOwner, {
      version: nileQuote.version,
      validUntil: inDays(31),
      lines: [{ itemId: amoxiItem.id, offerId: nileAmoxi.id, unitPrice: '100' }],
    });
    expect(tooLong.status).toBe(422);
    const stale = await step(nile.id, nileQuote.id, 'submit', nileOwner, {
      version: nileQuote.version + 1,
      validUntil: inDays(10),
      lines: [{ itemId: amoxiItem.id, offerId: nileAmoxi.id, unitPrice: '100' }],
    });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
  });

  it('takes the store’s prices, tells the buyer, and keeps each revision', async () => {
    const amoxiItem = itemOf(first, amoxi.id);
    const dewormerItem = itemOf(first, dewormer.id);
    const validUntil = inDays(10);
    const answered = await submitted(nile.id, nileQuote.id, nileOwner, {
      validUntil,
      lines: [
        { itemId: dewormerItem.id, offerId: nileDewormer.id, unitPrice: '28' },
        { itemId: amoxiItem.id, offerId: nileAmoxi.id, unitPrice: '100' },
      ],
    });
    expect(answered).toMatchObject({
      status: 'submitted',
      revision: 1,
      validUntil,
      deliveryFee: '45.00',
      note: null,
      totals: { linesTotal: '4560.00', deliveryFee: '45.00', total: '4605.00' },
      nextActions: ['submit', 'withdraw'],
      version: 2,
    });
    expect(answered.lines.map((line) => [line.position, line.itemId, line.quantity])).toEqual([
      [1, amoxiItem.id, 40],
      [2, dewormerItem.id, 20],
    ]);
    expect(answered.lines[0]).toMatchObject({
      unitPrice: '100.00',
      listUnitPrice: '110.00',
      lineTotal: '4000.00',
    });
    const [, submittedEvent] = await quoteEvents(nileQuote.id);
    expect(submittedEvent).toMatchObject({
      event_type: 'quotes.QuoteSubmitted',
      sequence_number: '2',
      payload: {
        status: 'submitted',
        revision: 1,
        lineCount: 2,
        linesTotal: '4560.00',
        deliveryFee: '45.00',
        total: '4605.00',
        validUntil,
      },
    });

    const buyerView = quoteOf(await readRequest(first.id), nile.id);
    // Nile has no InstaPay address: the buyer may accept with cash on delivery only.
    expect(buyerView).toMatchObject({
      status: 'submitted',
      nextActions: ['accept', 'reject'],
      paymentMethods: ['cod'],
    });

    const revised = await submitted(nile.id, nileQuote.id, nileOwner, {
      validUntil,
      deliveryFee: '40',
      note: 'Delivery within three days',
      lines: [
        { itemId: amoxiItem.id, offerId: nileAmoxi.id, unitPrice: '98' },
        { itemId: dewormerItem.id, offerId: nileDewormer.id, unitPrice: '28' },
      ],
    });
    expect(revised).toMatchObject({
      revision: 2,
      deliveryFee: '40.00',
      note: 'Delivery within three days',
      noteLanguage: 'en',
      totals: { linesTotal: '4480.00', deliveryFee: '40.00', total: '4520.00' },
      version: 3,
    });
    expect(
      await master<{ revision: number; n: string }>(
        'select revision, count(*) as n from quotes.quote_lines where quote_id = $1 group by revision order by revision',
        [nileQuote.id],
      ),
    ).toEqual([
      { revision: 1, n: '2' },
      { revision: 2, n: '2' },
    ]);
    // Every answer moved the request: a cancel with the version read before it is stale.
    expect((await readRequest(first.id)).version).toBe(3);
  });

  it('lets a store decline before it answers, and tells the buyer', async () => {
    const declined = await step(delta.id, deltaQuote.id, 'decline', deltaOwner, {
      version: deltaQuote.version,
      reason: 'Out of stock until March',
    });
    expect(declined.status, JSON.stringify(declined.body)).toBe(200);
    expect(declined.body).toMatchObject({
      status: 'declined',
      reason: 'Out of stock until March',
      nextActions: [],
    });
    const again = await step(delta.id, deltaQuote.id, 'decline', deltaOwner, {
      version: (declined.body as QuoteBody).version,
    });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({
      code: 'quotes.quote_not_open',
      params: { status: 'declined' },
    });
    expect((await readRequest(first.id)).status).toBe('open');
  });

  it('turns an accepted quote into an order once, holding the stock and opening the payment', async () => {
    const amoxiItem = itemOf(first, amoxi.id);
    const current = quoteOf(await readRequest(first.id), nile.id);

    // Another sale took most of the packs: nothing is written and the line is named.
    const shelf = await request(server())
      .put(`/v1/sellers/${nile.id}/offers/${nileAmoxi.id}/stock`)
      .set(bearer(nileOwner))
      .send({ onHand: 30, seen: 50 });
    expect(shelf.status, JSON.stringify(shelf.body)).toBe(200);
    const short = await accept(current.id, 'accept-key-short-0001', {
      version: current.version,
      paymentMethod: 'cod',
    });
    expect(short.status, JSON.stringify(short.body)).toBe(409);
    expect(short.body).toMatchObject({
      code: 'quotes.quote_out_of_date',
      params: { count: 1 },
      errors: [{ code: 'offers.only_available', params: { available: 30 }, itemId: amoxiItem.id }],
    });
    const restocked = await request(server())
      .put(`/v1/sellers/${nile.id}/offers/${nileAmoxi.id}/stock`)
      .set(bearer(nileOwner))
      .send({ onHand: 50, seen: 30 });
    expect(restocked.status, JSON.stringify(restocked.body)).toBe(200);

    const noInstapay = await accept(current.id, 'accept-key-instapay-01', {
      version: current.version,
      paymentMethod: 'instapay',
    });
    expect(noInstapay.status).toBe(422);
    expect(noInstapay.body).toMatchObject({
      code: 'quotes.payment_method_unavailable',
      errors: [{ pointer: '/paymentMethod', code: 'quotes.payment_method_unavailable' }],
    });
    const missingKey = await accept(current.id, undefined, {
      version: current.version,
      paymentMethod: 'cod',
    });
    expect(missingKey.status).toBe(400);

    const body = { version: current.version, paymentMethod: 'cod' };
    const response = await accept(current.id, 'accept-key-0001', body, clinicMember);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    accepted = response.body as AcceptedBody;
    expect(accepted).toMatchObject({
      quoteId: nileQuote.id,
      requestId: first.id,
      sellerId: nile.id,
      paymentMethod: 'cod',
      instapayAddress: null,
      linesTotal: '4480.00',
      deliveryFee: '40.00',
      totalDue: '4520.00',
      lineCount: 2,
    });
    expect(accepted.orderNumber).toMatch(/^\d+-1$/);

    const replay = await accept(current.id, 'accept-key-0001', body, clinicMember);
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(accepted);
    const reused = await accept(
      current.id,
      'accept-key-0001',
      { ...body, closeOtherQuotes: false },
      clinicMember,
    );
    expect(reused.status).toBe(422);
    expect((reused.body as ProblemBody).code).toBe('common.idempotency_key_reused');
    const twice = await accept(current.id, 'accept-key-0002', {
      ...body,
      version: current.version + 1,
    });
    expect(twice.status).toBe(409);
    expect(twice.body).toMatchObject({
      code: 'quotes.quote_not_open',
      params: { status: 'accepted' },
    });

    expect(
      await master(
        'select quote_id, offer_id, quantity, unit_price, list_unit_price, tier_min_quantity from orders.order_lines where order_id = $1 order by position',
        [accepted.orderId],
      ),
    ).toEqual([
      {
        quote_id: nileQuote.id,
        offer_id: nileAmoxi.id,
        quantity: 40,
        unit_price: '98.00000',
        list_unit_price: '120.00000',
        tier_min_quantity: null,
      },
      {
        quote_id: nileQuote.id,
        offer_id: nileDewormer.id,
        quantity: 20,
        unit_price: '28.00000',
        list_unit_price: '30.00000',
        tier_min_quantity: null,
      },
    ]);
    expect(
      await master(
        'select offer_id, reserved from offers.stock_levels where offer_id = any($1) order by reserved desc',
        [[nileAmoxi.id, nileDewormer.id]],
      ),
    ).toEqual([
      { offer_id: nileAmoxi.id, reserved: 40 },
      { offer_id: nileDewormer.id, reserved: 20 },
    ]);
    expect(
      await master('select method, status, amount from payments.payments where order_id = $1', [
        accepted.orderId,
      ]),
    ).toEqual([{ method: 'cod', status: 'pending', amount: '4520.00000' }]);
    const placed = await master<{ payload: Record<string, unknown> }>(
      "select payload from orders.outbox_events where aggregate_id = $1 and event_type = 'orders.OrderPlaced'",
      [accepted.orderId],
    );
    expect(placed).toHaveLength(1);
    const order = await request(server())
      .get(`/v1/organizations/${clinic.id}/orders/${accepted.orderId}`)
      .set(bearer(clinicOwner));
    expect(order.status, JSON.stringify(order.body)).toBe(200);
    expect(order.body).toMatchObject({ status: 'placed', sellerId: nile.id });

    const after = await readRequest(first.id);
    expect(after).toMatchObject({ status: 'closed', canCancel: false });
    expect(quoteOf(after, nile.id)).toMatchObject({
      status: 'accepted',
      orderId: accepted.orderId,
      nextActions: [],
      paymentMethods: [],
    });
    expect((await quoteEvents(nileQuote.id)).map((event) => event.event_type)).toEqual([
      'quotes.QuoteRequested',
      'quotes.QuoteSubmitted',
      'quotes.QuoteSubmitted',
      'quotes.QuoteAccepted',
    ]);
  });

  it('lets the buyer turn a quote down and close the request, telling the stores', async () => {
    const second = await asked(clinicOwner, {
      items: [{ productId: amoxi.id, quantity: 5 }],
      sellerIds: [nile.id, delta.id],
    });
    expect(second.number).toBe('1002');
    const fromDelta = quoteOf(second, delta.id);
    await submitted(delta.id, fromDelta.id, deltaOwner, {
      validUntil: inDays(5),
      lines: [{ itemId: itemOf(second, amoxi.id).id, offerId: deltaAmoxi.id, unitPrice: '120' }],
    });
    const deltaNow = quoteOf(await readRequest(second.id), delta.id);
    const rejected = await request(server())
      .post(`/v1/organizations/${clinic.id}/quotes/${fromDelta.id}/reject`)
      .set(bearer(clinicOwner))
      .send({ version: deltaNow.version, reason: 'Too expensive' });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    const afterReject = rejected.body as RequestBody;
    expect(quoteOf(afterReject, delta.id)).toMatchObject({
      status: 'rejected',
      reason: 'Too expensive',
    });
    expect(afterReject.status).toBe('open');

    const stale = await request(server())
      .post(`/v1/organizations/${clinic.id}/quote-requests/${second.id}/cancel`)
      .set(bearer(clinicOwner))
      .send({ version: second.version });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    const cancelled = await request(server())
      .post(`/v1/organizations/${clinic.id}/quote-requests/${second.id}/cancel`)
      .set(bearer(clinicMember))
      .send({ version: afterReject.version });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const closed = cancelled.body as RequestBody;
    expect(closed).toMatchObject({ status: 'closed', canCancel: false });
    expect(quoteOf(closed, nile.id)).toMatchObject({
      status: 'cancelled',
      cancelledBecause: 'request_cancelled',
    });
    const again = await request(server())
      .post(`/v1/organizations/${clinic.id}/quote-requests/${second.id}/cancel`)
      .set(bearer(clinicOwner))
      .send({ version: closed.version });
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('quotes.request_not_open');
    const late = await step(nile.id, quoteOf(closed, nile.id).id, 'submit', nileOwner, {
      version: quoteOf(closed, nile.id).version,
      validUntil: inDays(5),
      lines: [{ itemId: itemOf(second, amoxi.id).id, offerId: nileAmoxi.id, unitPrice: '100' }],
    });
    expect(late.status).toBe(409);
    expect((late.body as ProblemBody).code).toBe('quotes.quote_not_open');
    expect(
      (await quoteEvents(quoteOf(closed, nile.id).id)).map((event) => [
        event.event_type,
        event.payload.cancelledBecause ?? null,
      ]),
    ).toEqual([
      ['quotes.QuoteRequested', null],
      ['quotes.QuoteCancelled', 'request_cancelled'],
    ]);
  });

  it('keeps the other quotes open when asked, and closes the request when the last one ends', async () => {
    const third = await asked(clinicOwner, {
      items: [{ productId: amoxi.id, quantity: 10 }],
      sellerIds: [nile.id, delta.id],
    });
    const item = itemOf(third, amoxi.id);
    await submitted(nile.id, quoteOf(third, nile.id).id, nileOwner, {
      validUntil: inDays(5),
      lines: [{ itemId: item.id, offerId: nileAmoxi.id, unitPrice: '105' }],
    });
    await submitted(delta.id, quoteOf(third, delta.id).id, deltaOwner, {
      validUntil: inDays(5),
      deliveryFee: '0',
      lines: [{ itemId: item.id, offerId: deltaAmoxi.id, unitPrice: '115' }],
    });
    const fromDelta = quoteOf(await readRequest(third.id), delta.id);
    expect(fromDelta.paymentMethods).toEqual(['cod', 'instapay']);
    const response = await accept(fromDelta.id, 'accept-key-delta-01', {
      version: fromDelta.version,
      paymentMethod: 'instapay',
      closeOtherQuotes: false,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body).toMatchObject({
      paymentMethod: 'instapay',
      instapayAddress: 'delta.vet@instapay',
      linesTotal: '1150.00',
      deliveryFee: '0.00',
      totalDue: '1150.00',
    });
    const stillOpen = await readRequest(third.id);
    expect(stillOpen.status).toBe('open');
    const fromNile = quoteOf(stillOpen, nile.id);
    expect(fromNile.status).toBe('submitted');

    const withdrawn = await step(nile.id, fromNile.id, 'withdraw', nileOwner, {
      version: fromNile.version,
    });
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    expect(withdrawn.body).toMatchObject({
      status: 'withdrawn',
      nextActions: [],
      paymentMethods: [],
    });
    expect((await readRequest(third.id)).status).toBe('closed');
  });

  it('expires quotes whose time ran out and closes their requests', async () => {
    const unanswered = await asked(clinicOwner, {
      items: [{ productId: dewormer.id, quantity: 5 }],
      sellerIds: [nile.id],
    });
    const answeredRequest = await asked(clinicOwner, {
      items: [{ productId: amoxi.id, quantity: 2 }],
      sellerIds: [nile.id],
    });
    await submitted(nile.id, quoteOf(answeredRequest, nile.id).id, nileOwner, {
      validUntil: inDays(1),
      lines: [
        { itemId: itemOf(answeredRequest, amoxi.id).id, offerId: nileAmoxi.id, unitPrice: '115' },
      ],
    });
    const expiry = app.get(QuoteExpiry);
    expect(await expiry.expireDue(new Date())).toBe(0);
    expect(await expiry.expireDue(new Date(Date.now() + 8 * DAY))).toBe(2);
    expect(await expiry.expireDue(new Date(Date.now() + 8 * DAY))).toBe(0);
    for (const expired of [unanswered, answeredRequest]) {
      const after = await readRequest(expired.id);
      expect(after.status).toBe('closed');
      expect(quoteOf(after, nile.id)).toMatchObject({ status: 'expired', nextActions: [] });
    }
    const events = await quoteEvents(quoteOf(answeredRequest, nile.id).id);
    expect(events.at(-1)).toMatchObject({
      event_type: 'quotes.QuoteExpired',
      payload: { status: 'expired', answered: true },
    });
    const closedBy = await master<{ closed_by: string | null }>(
      'select closed_by from quotes.quotes where id = $1',
      [quoteOf(unanswered, nile.id).id],
    );
    expect(closedBy).toEqual([{ closed_by: null }]);
  });

  it('follows the quotes and buyer verification switches', async () => {
    const waiting = await asked(clinicOwner, {
      items: [{ productId: amoxi.id, quantity: 3 }],
      sellerIds: [nile.id],
    });
    await setSwitch('quotes', false);
    try {
      const off = await ask(clinicOwner, {
        addressId: alexandria.id,
        items: [{ productId: amoxi.id, quantity: 3 }],
        sellerIds: [nile.id],
      });
      expect(off.status).toBe(403);
      expect((off.body as ProblemBody).code).toBe('platform.feature_disabled');
      const quote = quoteOf(waiting, nile.id);
      const submit = await step(nile.id, quote.id, 'submit', nileOwner, {
        version: quote.version,
        validUntil: inDays(3),
        lines: [{ itemId: itemOf(waiting, amoxi.id).id, offerId: nileAmoxi.id, unitPrice: '100' }],
      });
      expect(submit.status).toBe(403);
      // Saying no and reading still work while quotes are off.
      const decline = await step(nile.id, quote.id, 'decline', nileOwner, {
        version: quote.version,
      });
      expect(decline.status, JSON.stringify(decline.body)).toBe(200);
      expect((await readRequest(waiting.id)).status).toBe('closed');
    } finally {
      await setSwitch('quotes', true);
    }

    await setSwitch('buyer_verification', true);
    try {
      const unverified = await ask(clinicOwner, {
        addressId: alexandria.id,
        items: [{ productId: amoxi.id, quantity: 3 }],
        sellerIds: [nile.id],
      });
      expect(unverified.status).toBe(403);
      expect((unverified.body as ProblemBody).code).toBe('quotes.buyer_not_verified');
    } finally {
      await setSwitch('buyer_verification', false);
    }
  });

  it('shows staff every request, filtered by store or organization', async () => {
    const forDelta = await request(server())
      .get(`/v1/admin/quote-requests?sellerId=${delta.id}`)
      .set(bearer(ops));
    expect(forDelta.status, JSON.stringify(forDelta.body)).toBe(200);
    const page = forDelta.body as { items: RequestBody[]; nextCursor: string | null };
    expect(page.items.map((item) => item.number).sort()).toEqual(['1001', '1002', '1003']);
    for (const item of page.items) {
      expect(item.canCancel).toBe(false);
      for (const quote of item.quotes) expect(quote.nextActions).toEqual([]);
    }
    const open = await request(server())
      .get('/v1/admin/quote-requests?status=open')
      .set(bearer(ops));
    expect((open.body as { items: RequestBody[] }).items).toEqual([]);
    const paged = await request(server())
      .get(`/v1/admin/quote-requests?organizationId=${clinic.id}&limit=2`)
      .set(bearer(ops));
    const firstPage = paged.body as { items: RequestBody[]; nextCursor: string | null };
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();
    const one = await request(server())
      .get(`/v1/admin/quote-requests/${first.id}`)
      .set(bearer(ops));
    expect(one.status).toBe(200);
    expect((one.body as RequestBody).number).toBe('1001');
    const buyer = await request(server()).get('/v1/admin/quote-requests').set(bearer(clinicOwner));
    expect(buyer.status).toBe(403);
  });

  it('tells the store it was asked and the buyer that a store answered, in each person’s language', async () => {
    const events = await deliver('notifications', ['quotes.outbox_events'], NOTIFIED_EVENTS);
    const requestedEvent = events.find(
      (event) => event.type === 'quotes.QuoteRequested' && event.aggregateId === nileQuote.id,
    );
    const toStore = await master<MessageRow>(
      "select user_id, channel, template_key, status, skip_reason, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email'",
      [requestedEvent?.id],
    );
    expect(toStore).toEqual([
      expect.objectContaining({
        user_id: nileOwner.user.id,
        template_key: 'quote_requested',
        status: 'queued',
        language_code: 'ar',
        subject: 'طلب عرض سعر رقم 1001',
        body: `وصلكم طلب عرض سعر رقم 1001 من عيادة الأمل على صنفين. أرسلوا أسعاركم أو اعتذروا من صفحة عروض الأسعار قبل ${dayWords(first.answerBy, 'ar')}.`,
      }),
    ]);

    const submittedEvent = events.find(
      (event) =>
        event.type === 'quotes.QuoteSubmitted' &&
        event.aggregateId === nileQuote.id &&
        event.sequenceNumber === 2,
    );
    const toBuyer = await master<MessageRow>(
      "select user_id, channel, template_key, status, skip_reason, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email' order by language_code",
      [submittedEvent?.id],
    );
    const validUntil = String(submittedEvent?.payload.validUntil);
    // The member who asked and the owner.
    expect(toBuyer.map((row) => [row.user_id, row.language_code])).toEqual([
      [clinicOwner.user.id, 'ar'],
      [clinicMember.user.id, 'en'],
    ]);
    expect(toBuyer[1]).toMatchObject({
      template_key: 'quote_submitted',
      subject: 'A quote from Nile Vet Supplies for request 1001',
      body: `Nile Vet Supplies sent a quote for your request 1001: ${price('4605.00', 'en')} with delivery, valid until ${dayWords(validUntil, 'en')}. Accept it to turn it into an order, or turn it down, from your quotes page.`,
    });
    expect(toBuyer[0]?.subject).toBe('عرض سعر من Nile Vet Supplies على الطلب رقم 1001');

    const declinedEvent = events.find(
      (event) => event.type === 'quotes.QuoteDeclined' && event.aggregateId === deltaQuote.id,
    );
    const declined = await master<MessageRow>(
      "select user_id, channel, template_key, status, skip_reason, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email' and user_id = $2",
      [declinedEvent?.id, clinicMember.user.id],
    );
    expect(declined[0]?.body).toBe(
      'Delta Vet will not quote for your request 1001. Reason: Out of stock until March',
    );
    // The buyer's own steps tell only the store.
    const rejectedEvent = events.find((event) => event.type === 'quotes.QuoteRejected');
    const toldOfRejection = await master<MessageRow>(
      "select user_id, channel, template_key, status, skip_reason, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email'",
      [rejectedEvent?.id],
    );
    expect(toldOfRejection).toEqual([
      expect.objectContaining({
        user_id: deltaOwner.user.id,
        template_key: 'quote_closed',
        body: 'لم يقبل المشتري عيادة الأمل عرضكم على طلب عرض السعر رقم 1002. السبب: Too expensive',
      }),
    ]);
  });

  it('refuses steps on a quote whose time ran out, and expires it when the buyer closes the request', async () => {
    const late = await asked(clinicOwner, {
      items: [{ productId: amoxi.id, quantity: 4 }],
      sellerIds: [nile.id, delta.id],
    });
    const fromDelta = quoteOf(late, delta.id);
    await submitted(delta.id, fromDelta.id, deltaOwner, {
      validUntil: inDays(2),
      lines: [{ itemId: itemOf(late, amoxi.id).id, offerId: deltaAmoxi.id, unitPrice: '120' }],
    });
    // Nile never answered and the buyer never took Delta's prices: both quotes' time runs out.
    await master(
      "update quotes.quote_requests set created_at = now() - interval '8 days', answer_by = now() - interval '1 day' where id = $1",
      [late.id],
    );
    await master(
      "update quotes.quotes set valid_until = now() - interval '1 minute' where id = $1",
      [fromDelta.id],
    );
    const stale = await readRequest(late.id);
    const nileNow = quoteOf(stale, nile.id);
    const deltaNow = quoteOf(stale, delta.id);
    expect([nileNow.status, deltaNow.status]).toEqual(['expired', 'expired']);

    const declined = await step(nile.id, nileNow.id, 'decline', nileOwner, {
      version: nileNow.version,
    });
    expect(declined.status).toBe(409);
    expect((declined.body as ProblemBody).code).toBe('quotes.answer_window_closed');
    const withdrawn = await step(delta.id, deltaNow.id, 'withdraw', deltaOwner, {
      version: deltaNow.version,
    });
    expect(withdrawn.status).toBe(409);
    expect((withdrawn.body as ProblemBody).code).toBe('quotes.quote_expired');
    const rejected = await request(server())
      .post(`/v1/organizations/${clinic.id}/quotes/${deltaNow.id}/reject`)
      .set(bearer(clinicOwner))
      .send({ version: deltaNow.version });
    expect(rejected.status).toBe(409);
    expect((rejected.body as ProblemBody).code).toBe('quotes.quote_expired');

    const cancelled = await request(server())
      .post(`/v1/organizations/${clinic.id}/quote-requests/${late.id}/cancel`)
      .set(bearer(clinicOwner))
      .send({ version: stale.version });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const closed = cancelled.body as RequestBody;
    expect(closed.status).toBe('closed');
    expect(quoteOf(closed, nile.id).status).toBe('expired');
    expect(quoteOf(closed, delta.id).status).toBe('expired');
    expect((await quoteEvents(nileNow.id)).map((event) => event.event_type)).toEqual([
      'quotes.QuoteRequested',
      'quotes.QuoteExpired',
    ]);
    expect((await quoteEvents(deltaNow.id)).at(-1)).toMatchObject({
      event_type: 'quotes.QuoteExpired',
      payload: { answered: true },
    });
  });

  it('prices an item on the offer that moved when its product was merged after the request', async () => {
    const [found] = await master<{ category_id: string }>(
      'select category_id from catalog.products where id = $1',
      [amoxi.id],
    );
    if (found === undefined) throw new Error('no category');
    const survivor = await publishedProduct(found.category_id, 'Ivermectin');
    const duplicate = await publishedProduct(found.category_id, 'Ivermectine');
    const moving = await offer(nile.id, nileOwner, {
      productId: duplicate.id,
      unitPrice: '80',
      onHand: 40,
    });
    const asking = await asked(clinicOwner, {
      items: [{ productId: duplicate.id, quantity: 6 }],
      sellerIds: [nile.id],
    });
    const merged = await request(server())
      .post(`/v1/admin/catalog/products/${survivor.id}/merge`)
      .set(bearer(admin))
      .send({
        duplicateId: duplicate.id,
        version: survivor.version,
        duplicateVersion: duplicate.version,
      });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    await deliver('offers', ['catalog.outbox_events'], ['catalog.ProductMerged']);

    const fromNile = quoteOf(asking, nile.id);
    const view = await sellerQuote(nile.id, fromNile.id, nileOwner);
    expect(view.items.map((item) => item.offer?.offerId ?? null)).toEqual([moving.id]);
    const answered = await submitted(nile.id, fromNile.id, nileOwner, {
      validUntil: inDays(3),
      lines: [{ itemId: itemOf(asking, duplicate.id).id, offerId: moving.id, unitPrice: '75' }],
    });
    expect(answered.status).toBe('submitted');
  });
});
