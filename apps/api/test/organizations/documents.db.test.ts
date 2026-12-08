import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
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

interface UploadPolicyBody {
  key: string;
  url: string;
  fields: Record<string, string>;
  expiresAt: string;
  maxBytes: number;
}

interface DocumentBody {
  id: string;
  kind: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

describe('organizations: uploads and verification documents', () => {
  let database: TestDatabase;
  let app: INestApplication;
  let s3: Server;
  let endpoint: string;
  const objects = new Map<string, { contentType: string; size: number }>();
  const s3Requests: string[] = [];
  const s3State = { failing: false };
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let owner: SessionBody;
  let member: SessionBody;
  let stranger: SessionBody;
  let organizationId: string;
  let upload: UploadPolicyBody;
  let document: DocumentBody;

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
  const startUpload = (session: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/uploads').set(as(session)).send(body);
  const documents = (): string => `/v1/organizations/${organizationId}/documents`;
  const attach = (session: SessionBody, body: Record<string, unknown>) =>
    request(server()).post(documents()).set(as(session)).send(body);

  beforeAll(async () => {
    database = await createTestDatabase();
    s3 = createServer((req, res) => {
      const key = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '').replace(
        /^\/[^/]+\//,
        '',
      );
      s3Requests.push(`${req.method ?? ''} ${key}`);
      const object = objects.get(key);
      if (s3State.failing) res.statusCode = 500;
      else if (req.method === 'HEAD' && object !== undefined) {
        res.setHeader('Content-Type', object.contentType);
        res.setHeader('Content-Length', String(object.size));
        res.statusCode = 200;
      } else if (req.method === 'HEAD') res.statusCode = 404;
      else if (req.method === 'DELETE') {
        objects.delete(key);
        res.statusCode = 204;
      } else res.statusCode = 405;
      res.end();
    });
    await new Promise<void>((resolve) => {
      s3.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });
    endpoint = `http://127.0.0.1:${String((s3.address() as AddressInfo).port)}`;
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    process.env.S3_BUCKET_UPLOADS = 'vet-test';
    process.env.S3_ENDPOINT = endpoint;
    process.env.AWS_REGION = 'eu-north-1';
    process.env.AWS_ACCESS_KEY_ID = 'test';
    process.env.AWS_SECRET_ACCESS_KEY = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    owner = await signUp('dr.mona@clinic.eg');
    member = await signUp('assistant@clinic.eg');
    stranger = await signUp('+201098765432');
    const created = await request(server())
      .post('/v1/organizations')
      .set(as(owner))
      .send({ name: 'عيادة الأمل', buyerType: 'clinic' });
    expect(created.status).toBe(201);
    organizationId = (created.body as { id: string }).id;
    await master(
      "insert into organizations.members (organization_id, user_id, role) values ($1, $2, 'member')",
      [organizationId, member.user.id],
    );
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
    await new Promise<void>((resolve) => {
      s3.close(() => {
        resolve();
      });
    });
  });

  it('starts an upload only for a signed-in user, an accepted type and size', async () => {
    const anonymous = await request(server())
      .post('/v1/uploads')
      .send({ kind: 'verification_document', contentType: 'application/pdf', sizeBytes: 100 });
    expect(anonymous.status).toBe(401);

    const gif = await startUpload(owner, {
      kind: 'verification_document',
      contentType: 'image/gif',
      sizeBytes: 100,
    });
    expect(gif.status).toBe(422);
    expect(gif.body).toMatchObject({
      code: 'uploads.unsupported_content_type',
      params: { kind: 'verification_document', contentType: 'image/gif' },
    });

    const huge = await startUpload(owner, {
      kind: 'verification_document',
      contentType: 'application/pdf',
      sizeBytes: 11 * 1024 * 1024,
    });
    expect(huge.status).toBe(422);
    expect(huge.body).toMatchObject({
      code: 'uploads.too_large',
      params: { maxBytes: 10 * 1024 * 1024, maxMegabytes: 10 },
      detail: 'الحد الأقصى لحجم الملف 10 ميجابايت.',
    });
  });

  it('hands out a signed POST policy for the bucket', async () => {
    const response = await startUpload(owner, {
      kind: 'verification_document',
      contentType: 'application/pdf',
      sizeBytes: 1234,
    });
    expect(response.status).toBe(201);
    upload = response.body as UploadPolicyBody;
    expect(upload.key).toMatch(/^verification-documents\/[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\.pdf$/);
    expect(upload.url).toBe(`${endpoint}/vet-test`);
    expect(upload.fields).toMatchObject({ key: upload.key, 'Content-Type': 'application/pdf' });
    expect(upload.fields.Policy).toBeTypeOf('string');
    expect(upload.fields['X-Amz-Signature']).toMatch(/^[0-9a-f]{64}$/);
    expect(upload.maxBytes).toBe(10 * 1024 * 1024);
    const ttl = new Date(upload.expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(14 * 60_000);
    expect(ttl).toBeLessThanOrEqual(15 * 60_000);
    expect(s3Requests).toHaveLength(0);
  });

  it('attaches a document only once the object exists, for owners, under its own prefix', async () => {
    const early = await attach(owner, { kind: 'commercial_register', uploadKey: upload.key });
    expect(early.status).toBe(422);
    expect(early.body).toMatchObject({ code: 'organizations.document_upload_missing' });
    expect(s3Requests).toEqual([`HEAD ${upload.key}`]);

    const foreign = await attach(owner, {
      kind: 'tax_card',
      uploadKey: upload.key.replace('verification-documents/', 'payment-proofs/'),
    });
    expect(foreign.status).toBe(422);
    expect(foreign.body).toMatchObject({ code: 'common.validation_failed' });

    objects.set(upload.key, { contentType: 'application/pdf', size: 1234 });
    const byMember = await attach(member, { kind: 'commercial_register', uploadKey: upload.key });
    expect(byMember.status).toBe(403);
    const byStranger = await attach(stranger, {
      kind: 'commercial_register',
      uploadKey: upload.key,
    });
    expect(byStranger.status).toBe(404);

    const attached = await attach(owner, { kind: 'commercial_register', uploadKey: upload.key });
    expect(attached.status).toBe(201);
    document = attached.body as DocumentBody;
    expect(document).toMatchObject({
      kind: 'commercial_register',
      contentType: 'application/pdf',
      sizeBytes: 1234,
    });
    expect(JSON.stringify(attached.body)).not.toContain(upload.key);

    const again = await attach(owner, { kind: 'tax_card', uploadKey: upload.key });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'organizations.document_already_attached' });
  });

  it('lists documents for members and signs short-lived download links', async () => {
    const list = await request(server()).get(documents()).set(as(member));
    expect(list.status).toBe(200);
    expect((list.body as { documents: DocumentBody[] }).documents).toEqual([document]);
    const hidden = await request(server()).get(documents()).set(as(stranger));
    expect(hidden.status).toBe(404);

    const link = await request(server())
      .get(`${documents()}/${document.id}/download-url`)
      .set(as(member));
    expect(link.status).toBe(200);
    const body = link.body as { url: string; expiresAt: string };
    expect(body.url.startsWith(`${endpoint}/vet-test/${upload.key}?`)).toBe(true);
    expect(body.url).toContain('X-Amz-Signature=');
    expect(new Date(body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(5 * 60_000);

    const rows = await master<{ storage_key: string }>(
      'select storage_key from organizations.verification_documents',
    );
    expect(rows).toEqual([{ storage_key: upload.key }]);
  });

  it('answers 503 with Retry-After while storage is down, and removes file and row together', async () => {
    s3State.failing = true;
    const down = await request(server()).delete(`${documents()}/${document.id}`).set(as(owner));
    s3State.failing = false;
    expect(down.status).toBe(503);
    expect(down.body).toMatchObject({ code: 'uploads.storage_unavailable' });
    expect(down.headers['retry-after']).toBe('30');
    expect(await master('select id from organizations.verification_documents')).toHaveLength(1);

    const byMember = await request(server())
      .delete(`${documents()}/${document.id}`)
      .set(as(member));
    expect(byMember.status).toBe(403);

    const removed = await request(server()).delete(`${documents()}/${document.id}`).set(as(owner));
    expect(removed.status).toBe(204);
    expect(objects.has(upload.key)).toBe(false);
    expect(s3Requests).toContain(`DELETE ${upload.key}`);
    expect(await master('select id from organizations.verification_documents')).toHaveLength(0);

    const again = await request(server()).delete(`${documents()}/${document.id}`).set(as(owner));
    expect(again.status).toBe(404);
  });
});
