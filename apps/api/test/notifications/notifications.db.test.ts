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
import { Deliveries } from '../../src/modules/notifications/application/deliveries.js';
import {
  type SendJobData,
  sendQueue,
} from '../../src/modules/notifications/infrastructure/delivery-queue.js';
import { DeliverySender } from '../../src/modules/notifications/infrastructure/delivery-sender.js';
import {
  CHANNELS,
  isChannel,
  isTemplateKey,
  messageKind,
  TEMPLATE_KEYS,
  templateGaps,
} from '../../src/modules/notifications/domain/template.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
import { Queues } from '../../src/shared/jobs/index.js';
import {
  MESSAGE_SENDERS,
  type MessageSenders,
  type OutboundMessage,
  ProviderError,
  type SendResult,
} from '../../src/shared/messaging/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  version: number;
  status: string;
}

interface TranslationBody {
  subject: string | null;
  body: string;
  whatsapp: { reviewStatus: string } | null;
}

interface TemplateBody {
  key: string;
  enabled: boolean;
  channels: string[];
  params: string[];
  translations: Record<string, TranslationBody | undefined>;
  version: number;
}

interface DeliveryBody {
  id: string;
  userId: string;
  channel: string;
  status: string;
  skipReason: string | null;
  recipient: string | null;
  subject: string | null;
  body: string | null;
  languageCode: string;
  error: string | null;
  providerMessageId: string | null;
  attempts: number;
  enqueuedAt: string | null;
}

interface DeliveryPageBody {
  deliveries: DeliveryBody[];
  nextCursor: string | null;
}

interface ProblemBody {
  type: string;
  errors?: { pointer: string; code: string }[];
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

interface DeliveryRow {
  id: string;
  channel: string;
  template_key: string;
  status: string;
  skip_reason: string | null;
  recipient_address: string | null;
  subject: string | null;
  body: string | null;
  language_code: string;
  error: string | null;
  provider_message_id: string | null;
  attempts: number;
  enqueued_at: Date | null;
  sent_at: Date | null;
  failed_at: Date | null;
}

const OUTBOX_COLUMNS =
  'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, request_context, occurred_at';
const DELIVERY_COLUMNS =
  'id, channel, template_key, status, skip_reason, recipient_address, subject, body, language_code, error, provider_message_id, attempts, enqueued_at, sent_at, failed_at';

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
  minOrderValue: '500',
};

const ownerEmail = 'nile.owner@notifications-test.eg';
const phoneNumber = '+201001234567';

describe('notifications: templates, deliveries for events, test messages and erasure', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let owner: SessionBody;
  let phoneUser: SessionBody;
  let englishUser: SessionBody;
  let nile: SellerBody;

  /** The providers, replaced: what was sent, and a failure to answer with. */
  const sent: OutboundMessage[] = [];
  let failure: Error | undefined;
  const fakeSender = (channel: string) => ({
    send(message: OutboundMessage): Promise<SendResult> {
      if (failure !== undefined) return Promise.reject(failure);
      sent.push(message);
      return Promise.resolve({ providerMessageId: `${channel}-${String(sent.length)}` });
    },
  });
  const senders: MessageSenders = {
    email: fakeSender('email'),
    sms: fakeSender('sms'),
    whatsapp: fakeSender('whatsapp'),
  };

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
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SessionBody;
  }

  async function signUp(identifier: string, staffRole?: string): Promise<SessionBody> {
    const response = await request(server())
      .post('/v1/auth/sign-up')
      .send({ identifier, password });
    expect(response.status, JSON.stringify(response.body)).toBe(202);
    const session = await signIn(identifier);
    if (staffRole === undefined) return session;
    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      session.user.id,
      staffRole,
    ]);
    return signIn(identifier); // roles ride in the token
  }

  const templates = (who: SessionBody) =>
    request(server()).get('/v1/admin/notifications/templates').set(bearer(who));
  async function template(key: string): Promise<TemplateBody> {
    const response = await request(server())
      .get(`/v1/admin/notifications/templates/${key}`)
      .set(bearer(ops));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as TemplateBody;
  }
  const put = (who: SessionBody, key: string, body: Record<string, unknown>) =>
    request(server()).put(`/v1/admin/notifications/templates/${key}`).set(bearer(who)).send(body);
  const preview = (key: string, body: Record<string, unknown>) =>
    request(server())
      .post(`/v1/admin/notifications/templates/${key}/preview`)
      .set(bearer(ops))
      .send(body);
  const testMessage = (who: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/admin/notifications/test-messages').set(bearer(who)).send(body);
  const list = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/notifications/deliveries${query}`).set(bearer(who));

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

  /** Stands in for the relay and the worker: hands the event to this module's consumer. */
  async function consume(event: DomainEvent): Promise<void> {
    await app.get(EventConsumers).process('notifications', {
      id: deliveryJobId(event.id, 'notifications'),
      data: event,
    } as unknown as Job);
  }

  async function latestEvent(
    table: string,
    where: string,
    values: unknown[],
  ): Promise<DomainEvent> {
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from ${table} where ${where} order by sequence_number desc limit 1`,
      values,
    );
    const row = rows[0];
    if (row === undefined) throw new Error(`No event in ${table} where ${where}`);
    return toEvent(row);
  }

  const deliveriesOf = (userId: string) =>
    master<DeliveryRow>(
      `select ${DELIVERY_COLUMNS} from notifications.deliveries where user_id = $1 order by channel`,
      [userId],
    );
  async function deliveryRow(id: string): Promise<DeliveryRow> {
    const rows = await master<DeliveryRow>(
      `select ${DELIVERY_COLUMNS} from notifications.deliveries where id = $1`,
      [id],
    );
    const row = rows[0];
    if (row === undefined) throw new Error(`No delivery ${id}`);
    return row;
  }

  const byChannel = (rows: DeliveryBody[]) =>
    [...rows].sort((a, b) => a.channel.localeCompare(b.channel));

  async function drainQueues(): Promise<void> {
    const queues = app.get(Queues);
    for (const channel of CHANNELS) await queues.get(sendQueue(channel)).drain(true);
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(MESSAGE_SENDERS)
      .useValue(senders)
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    await drainQueues();
    admin = await signUp('admin@notifications-test.eg', 'admin');
    ops = await signUp('ops@notifications-test.eg', 'ops');
    owner = await signUp(ownerEmail);
    phoneUser = await signUp(phoneNumber);
    englishUser = await signUp('reader@notifications-test.eg');
    const english = await request(server())
      .patch('/v1/me')
      .set(bearer(englishUser))
      .send({ preferredLanguage: 'en' });
    expect(english.status, JSON.stringify(english.body)).toBe(200);
  });

  afterAll(async () => {
    await drainQueues();
    await app.close();
    await database.drop();
  });

  it('lists the seeded templates for staff, with the values each may use', async () => {
    const response = await templates(ops);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const listed = (response.body as { templates: TemplateBody[] }).templates;
    // One seeded row for every kind of message the code sends, and no other.
    expect(listed.map((row) => row.key).sort()).toEqual([...TEMPLATE_KEYS].sort());
    expect(listed.map((row) => row.key)).toEqual(
      expect.arrayContaining(['seller_approved', 'stock_low', 'order_placed', 'payment_refunded']),
    );
    // Every seeded text compiles, uses only the values its kind carries and is complete (WhatsApp
    // aside: it waits for Meta to approve each template, which staff record).
    for (const row of listed) {
      if (!isTemplateKey(row.key)) throw new Error(`Unknown template ${row.key}`);
      const input = {
        enabled: row.enabled,
        channels: row.channels.filter(isChannel).filter((channel) => channel !== 'whatsapp'),
        translations: Object.entries(row.translations).map(([languageCode, translation]) => ({
          languageCode,
          subject: translation?.subject ?? null,
          body: translation?.body ?? '',
          whatsapp: null,
        })),
      };
      expect(templateGaps(input, messageKind(row.key), ['ar', 'en']), row.key).toEqual([]);
    }
    const approved = listed.find((row) => row.key === 'seller_approved');
    expect(approved).toMatchObject({ enabled: true, params: ['storeName'], version: 1 });
    expect([...(approved?.channels ?? [])].sort()).toEqual(['email', 'sms']);
    expect(Object.keys(approved?.translations ?? {}).sort()).toEqual(['ar', 'en']);
    expect(approved?.translations.ar?.body).toContain('{storeName}');
    expect(approved?.translations.ar?.whatsapp).toBeNull();
    const test = listed.find((row) => row.key === 'test_message');
    expect([...(test?.channels ?? [])].sort()).toEqual(['email', 'sms', 'whatsapp']);
    expect(test?.translations.ar?.whatsapp).toEqual({
      templateName: 'test_message',
      languageCode: 'ar_EG',
      reviewStatus: 'pending',
      parameters: ['channel'],
    });
    expect((await templates(owner)).status).toBe(403);
  });

  it('refuses words that would fail at send time, and lists each gap', async () => {
    const current = await template('seller_approved');
    const response = await put(admin, 'seller_approved', {
      enabled: true,
      channels: ['email', 'sms'],
      translations: {
        ar: { subject: current.translations.ar?.subject, body: '{storeName' },
        en: { subject: '{reason} for {storeName}', body: current.translations.en?.body },
      },
      version: current.version,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(422);
    const problem = response.body as ProblemBody;
    expect(problem.type).toContain('notifications.template_incomplete');
    expect(problem.errors).toMatchObject([
      { pointer: '/translations/ar/body', code: 'validation.invalid_format' },
      { pointer: '/translations/en/subject', code: 'validation.unknown_parameter' },
    ]);

    const incomplete = await put(admin, 'seller_approved', {
      enabled: true,
      channels: ['email'],
      translations: { ar: { subject: null, body: 'مرحباً {storeName}' } },
      version: current.version,
    });
    expect(incomplete.status).toBe(422);
    expect((incomplete.body as ProblemBody).errors).toMatchObject([
      { pointer: '/translations/ar/subject', code: 'validation.required' },
      { pointer: '/translations/en/body', code: 'validation.required' },
    ]);
    expect((await template('seller_approved')).version).toBe(current.version);
    expect((await put(ops, 'seller_approved', {})).status).toBe(403);
  });

  it('saves new words with a new version and an audit entry', async () => {
    const current = await template('seller_approved');
    const body = {
      enabled: true,
      channels: ['email', 'sms'],
      translations: {
        ar: {
          subject: current.translations.ar?.subject,
          body: 'مرحباً بمتجر {storeName} في المنصة.',
        },
        en: {
          subject: current.translations.en?.subject,
          body: 'Welcome to the marketplace, {storeName}.',
        },
      },
      version: current.version,
    };
    const response = await put(admin, 'seller_approved', body);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const saved = response.body as TemplateBody;
    expect(saved.version).toBe(current.version + 1);
    expect(saved.translations.en?.body).toBe('Welcome to the marketplace, {storeName}.');
    expect((await put(admin, 'seller_approved', body)).status).toBe(409);

    const audits = await master<{
      payload: { action: string; entityType: string; after: Record<string, unknown> };
    }>(
      "select payload from notifications.outbox_events where event_type = 'notifications.AuditRecorded' order by id",
    );
    expect(audits.at(-1)?.payload).toMatchObject({
      action: 'template.updated',
      entityType: 'notifications.template',
    });
    expect(audits.at(-1)?.payload.after['body.en']).toBe(
      'Welcome to the marketplace, {storeName}.',
    );
  });

  it('previews a template with sample values and Arabic plurals', async () => {
    const arabic = await preview('stock_low', { language: 'ar', values: { available: 3 } });
    expect(arabic.status, JSON.stringify(arabic.body)).toBe(200);
    expect(arabic.body).toMatchObject({
      languageCode: 'ar',
      subject: 'المخزون منخفض: Drontal Plus 20 tablets',
      whatsapp: null,
    });
    expect((arabic.body as { body: string }).body).toContain('3 عبوات');
    const english = await preview('stock_low', { language: 'en' });
    expect(english.status).toBe(200);
    expect((english.body as { body: string }).body).toContain('3 packs of Drontal Plus 20 tablets');
    expect((await preview('stock_low', { language: 'fr' })).status).toBe(404);
    const whatsapp = await preview('test_message', {
      language: 'ar',
      values: { channel: 'واتساب' },
    });
    expect(whatsapp.body).toMatchObject({
      whatsapp: { templateName: 'test_message', languageCode: 'ar_EG', parameters: ['واتساب'] },
    });
  });

  it('previews every message in both languages, amounts written as prices in each', async () => {
    for (const key of TEMPLATE_KEYS) {
      for (const language of ['ar', 'en']) {
        const response = await preview(key, { language });
        expect(response.status, `${key} ${language}: ${JSON.stringify(response.body)}`).toBe(200);
        const rendered = response.body as { subject: string | null; body: string };
        // Every value was filled in: no placeholder is left in the words.
        expect(`${rendered.subject ?? ''} ${rendered.body}`, `${key} ${language}`).not.toMatch(
          /[{}]/,
        );
      }
    }
    const english = await preview('order_accepted', { language: 'en' });
    expect((english.body as { body: string }).body).toBe(
      `Nile Vet Supplies accepted order 1042-1. Transfer ${formatPrice(Money.of('1285.50'), 'en')} by InstaPay to nile.vet@instapay, then send the transfer reference from the order page: the order ships once the store confirms the money.`,
    );
    const arabic = await preview('order_placed', {
      language: 'ar',
      values: { lineCount: 12, paymentMethod: 'cod' },
    });
    expect((arabic.body as { body: string }).body).toBe(
      `وصلكم طلب جديد رقم 1042-1 من Maadi Vet Clinic: 12 صنفًا بإجمالي ${formatPrice(Money.of('1285.50'), 'ar')}، والدفع نقدًا عند الاستلام. اقبلوا الطلب أو ارفضوه من صفحة الطلبات.`,
    );
  });

  it('queues a message to the seller team when a seller is approved, once per event', async () => {
    const created = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(nileApplication);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    nile = created.body as SellerBody;
    const approved = await request(server())
      .post(`/v1/admin/sellers/${nile.id}/approve`)
      .set(bearer(admin))
      .send({ version: nile.version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);

    const event = await latestEvent(
      'sellers.outbox_events',
      'aggregate_id = $1 and event_type = $2',
      [nile.id, 'sellers.SellerApproved'],
    );
    await consume(event);
    const rows = await deliveriesOf(owner.user.id);
    expect(
      rows.map((row) => [row.channel, row.status, row.skip_reason, row.language_code]),
    ).toEqual([
      ['email', 'queued', null, 'ar'],
      ['sms', 'skipped', 'no_address', 'ar'],
    ]);
    expect(rows[0]).toMatchObject({
      template_key: 'seller_approved',
      recipient_address: ownerEmail,
      body: 'مرحباً بمتجر Nile Vet Supplies في المنصة.',
      attempts: 0,
      enqueued_at: null,
    });
    expect(rows[0]?.subject).toContain('Nile Vet Supplies');
    expect(rows[1]?.recipient_address).toBeNull();

    // The same event again (a redelivery) adds nothing: one row per event, person and channel.
    expect(await app.get(Deliveries).queueForEvent(event)).toMatchObject({
      templateKeys: ['seller_approved'],
      recipients: 1,
    });
    expect(await deliveriesOf(owner.user.id)).toHaveLength(2);
  });

  it('hands a queued row to the channel job, which sends it through the provider', async () => {
    const deliveries = app.get(Deliveries);
    expect(await deliveries.relayOnce()).toBe(1);
    const [row] = await deliveriesOf(owner.user.id);
    if (row === undefined) throw new Error('No delivery');
    expect(row.enqueued_at).not.toBeNull();
    expect(row.status).toBe('queued');

    const queue = app.get(Queues).get(sendQueue('email'));
    const jobs = (await queue.getJobs(['waiting', 'delayed', 'prioritized'])) as Job<SendJobData>[];
    const job = jobs.find((candidate) => candidate.data.deliveryId === row.id);
    if (job === undefined) throw new Error('The email job is missing');
    await app.get(DeliverySender).process('email', job);
    await job.remove();

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      channel: 'email',
      to: ownerEmail,
      text: 'مرحباً بمتجر Nile Vet Supplies في المنصة.',
    });
    expect(await deliveryRow(row.id)).toMatchObject({
      status: 'sent',
      provider_message_id: 'email-1',
      attempts: 1,
      error: null,
    });
    expect((await deliveryRow(row.id)).sent_at).not.toBeNull();
    // Nothing left for the relay.
    expect(await deliveries.relayOnce()).toBe(0);
  });

  it('records a failed attempt, then a final failure, and lets staff queue it again', async () => {
    const requested = await testMessage(admin, { userId: owner.user.id, channels: ['email'] });
    expect(requested.status, JSON.stringify(requested.body)).toBe(202);
    const [delivery] = (requested.body as { deliveries: DeliveryBody[] }).deliveries;
    if (delivery === undefined) throw new Error('No delivery');
    expect(delivery).toMatchObject({
      channel: 'email',
      status: 'queued',
      recipient: 'n***@notifications-test.eg',
      languageCode: 'ar',
      subject: 'رسالة تجريبية من المتجر',
      body: 'هذه رسالة تجريبية بالعربية وصلتك عبر email. لا حاجة لأي إجراء.',
    });

    const deliveries = app.get(Deliveries);
    expect(await deliveries.relayOnce()).toBe(1);
    failure = new ProviderError('email', 'SES refused the message for 01234567890123');
    await expect(deliveries.send(delivery.id, { final: false })).rejects.toThrow(ProviderError);
    let row = await deliveryRow(delivery.id);
    expect(row).toMatchObject({ status: 'queued', attempts: 1 });
    expect(row.error).toContain('ProviderError');
    expect(row.error).not.toContain('01234567890123');

    await expect(deliveries.send(delivery.id, { final: true })).rejects.toThrow(ProviderError);
    row = await deliveryRow(delivery.id);
    expect(row).toMatchObject({ status: 'failed', attempts: 2 });
    expect(row.failed_at).not.toBeNull();

    const failed = await list(ops, '?status=failed');
    expect(failed.status).toBe(200);
    expect((failed.body as DeliveryPageBody).deliveries.map((item) => item.id)).toEqual([
      delivery.id,
    ]);

    const retried = await request(server())
      .post(`/v1/admin/notifications/deliveries/${delivery.id}/retry`)
      .set(bearer(admin))
      .send();
    expect(retried.status, JSON.stringify(retried.body)).toBe(202);
    expect(retried.body).toMatchObject({
      id: delivery.id,
      status: 'queued',
      error: null,
      enqueuedAt: null,
    });
    const again = await request(server())
      .post(`/v1/admin/notifications/deliveries/${delivery.id}/retry`)
      .set(bearer(admin))
      .send();
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).type).toContain('notifications.delivery_not_failed');

    failure = undefined;
    expect(await deliveries.relayOnce()).toBe(1);
    expect(await deliveries.send(delivery.id, { final: false })).toBe('sent');
    expect(sent.at(-1)).toMatchObject({ channel: 'email', to: ownerEmail });
    expect(await deliveryRow(delivery.id)).toMatchObject({
      status: 'sent',
      attempts: 3,
      error: null,
    });
  });

  it("sends a test message in the person's language on their channels", async () => {
    const english = await testMessage(admin, { userId: englishUser.user.id });
    expect(english.status, JSON.stringify(english.body)).toBe(202);
    const rows = byChannel((english.body as { deliveries: DeliveryBody[] }).deliveries);
    expect(rows.map((row) => [row.channel, row.status, row.skipReason])).toEqual([
      ['email', 'queued', null],
      ['sms', 'skipped', 'no_address'],
      ['whatsapp', 'skipped', 'no_address'],
    ]);
    expect(rows[0]).toMatchObject({
      languageCode: 'en',
      recipient: 'r***@notifications-test.eg',
      subject: 'A test message from the store',
      body: 'This is a test message in English, sent to you by email. Nothing to do.',
    });

    const arabic = await testMessage(admin, {
      userId: phoneUser.user.id,
      channels: ['sms', 'whatsapp'],
    });
    expect(arabic.status, JSON.stringify(arabic.body)).toBe(202);
    const phoneRows = byChannel((arabic.body as { deliveries: DeliveryBody[] }).deliveries);
    expect(phoneRows.map((row) => [row.channel, row.status, row.skipReason])).toEqual([
      ['sms', 'queued', null],
      ['whatsapp', 'skipped', 'whatsapp_not_approved'],
    ]);
    expect(phoneRows[0]).toMatchObject({
      languageCode: 'ar',
      recipient: '+20*******567',
      body: 'هذه رسالة تجريبية بالعربية وصلتك عبر sms. لا حاجة لأي إجراء.',
    });

    const noEmail = await testMessage(admin, { userId: phoneUser.user.id, channels: ['email'] });
    expect(noEmail.status).toBe(422);
    expect((noEmail.body as ProblemBody).type).toContain('notifications.no_address_for_channel');
    expect((await testMessage(admin, { userId: randomUUID() })).status).toBe(404);
    expect((await testMessage(ops, { userId: owner.user.id })).status).toBe(403);
  });

  it('lists deliveries newest first with masked addresses, by person and page', async () => {
    const page = await list(ops, `?userId=${owner.user.id}&limit=2`);
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    const first = page.body as DeliveryPageBody;
    expect(first.deliveries).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(first.deliveries[0]?.status).toBe('sent'); // the test message, the newest
    for (const item of first.deliveries) {
      expect(item.userId).toBe(owner.user.id);
      expect(item.recipient === null || item.recipient === 'n***@notifications-test.eg').toBe(true);
    }
    const rest = await list(
      ops,
      `?userId=${owner.user.id}&limit=2&before=${first.nextCursor ?? ''}`,
    );
    expect(rest.status).toBe(200);
    expect((rest.body as DeliveryPageBody).deliveries).toHaveLength(1);
    expect((rest.body as DeliveryPageBody).nextCursor).toBeNull();

    const skipped = await list(ops, `?userId=${owner.user.id}&status=skipped&channel=sms`);
    expect((skipped.body as DeliveryPageBody).deliveries.map((item) => item.skipReason)).toEqual([
      'no_address',
    ]);
    const one = await request(server())
      .get(`/v1/admin/notifications/deliveries/${first.deliveries[0]?.id ?? ''}`)
      .set(bearer(ops));
    expect(one.status).toBe(200);
    expect(one.body).toMatchObject({ id: first.deliveries[0]?.id, channel: 'email' });
    expect((await list(owner)).status).toBe(403);
  });

  it('clears the addresses and words of an erased person, and sends nothing to them', async () => {
    const erased = await request(server())
      .post('/v1/me/erasure')
      .set(bearer(phoneUser))
      .send({ password });
    expect(erased.status, JSON.stringify(erased.body)).toBe(204);
    const event = await latestEvent(
      'identity.outbox_events',
      "event_type = 'identity.UserErased' and payload->>'userId' = $1",
      [phoneUser.user.id],
    );
    await consume(event);

    const rows = await deliveriesOf(phoneUser.user.id);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.recipient_address).toBeNull();
      expect(row.subject).toBeNull();
      expect(row.body).toBeNull();
    }
    const sms = rows.find((row) => row.channel === 'sms');
    if (sms === undefined) throw new Error('No SMS row');
    expect(sms.status).toBe('queued');

    const deliveries = app.get(Deliveries);
    expect(await deliveries.relayOnce()).toBeGreaterThanOrEqual(1);
    expect(await deliveries.send(sms.id, { final: false })).toBe('skipped');
    expect(await deliveryRow(sms.id)).toMatchObject({
      status: 'failed',
      error: 'Recipient erased before sending',
    });
    expect(sent.filter((message) => message.to === phoneNumber)).toHaveLength(0);
  });
});
