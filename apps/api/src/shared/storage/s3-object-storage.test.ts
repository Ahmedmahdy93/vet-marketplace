import { Logger } from '@nestjs/common';
import { DomainError } from '@vet/contracts';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { storageConfig } from './config.js';
import { S3ObjectStorage, UnavailableObjectStorage } from './s3-object-storage.js';

/** Enough of S3 for HEAD, GET and DELETE on `/bucket/key`; every request is logged. */
function fakeS3(
  objects: Map<string, { contentType: string; size: number; body?: string }>,
  requests: string[],
  state: { failing: boolean },
): Server {
  return createServer((req, res) => {
    const key = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '').replace(/^\/[^/]+\//, '');
    requests.push(`${req.method ?? ''} ${key}`);
    if (state.failing) {
      res.statusCode = 500;
      res.end();
      return;
    }
    const object = objects.get(key);
    if (req.method === 'HEAD') {
      if (object === undefined) {
        res.statusCode = 404;
      } else {
        res.setHeader('Content-Type', object.contentType);
        res.setHeader('Content-Length', String(object.size));
        res.statusCode = 200;
      }
      res.end();
      return;
    }
    if (req.method === 'GET') {
      if (object === undefined) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const body = Buffer.from(object.body ?? '', 'utf8');
      res.setHeader('Content-Type', object.contentType);
      res.setHeader('Content-Length', String(body.length));
      res.statusCode = 200;
      res.end(body);
      return;
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      res.statusCode = 204;
      res.end();
      return;
    }
    res.statusCode = 405;
    res.end();
  });
}

describe('S3 object storage', () => {
  const objects = new Map<string, { contentType: string; size: number; body?: string }>();
  const requests: string[] = [];
  const state = { failing: false };
  let server: Server;
  let endpoint: string;
  let storage: S3ObjectStorage;
  const key = 'verification-documents/2026/12/01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8e.pdf';

  beforeAll(async () => {
    Logger.overrideLogger(false);
    server = fakeS3(objects, requests, state);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });
    endpoint = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const config = storageConfig({
      S3_BUCKET_UPLOADS: 'vet-test',
      S3_ENDPOINT: endpoint,
      AWS_REGION: 'eu-north-1',
      UPLOAD_POLICY_TTL_SECONDS: '600',
      DOWNLOAD_URL_TTL_SECONDS: '120',
    });
    if (!config.configured) throw new Error('not configured');
    storage = new S3ObjectStorage(config, {
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      maxAttempts: 1,
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  it('needs a bucket and a region, and is off without a bucket', () => {
    expect(storageConfig({})).toEqual({ configured: false });
    expect(() => storageConfig({ S3_BUCKET_UPLOADS: 'vet-uploads' })).toThrow(/AWS_REGION/);
    expect(
      storageConfig({ S3_BUCKET_UPLOADS: 'vet-uploads', AWS_REGION: 'eu-north-1' }),
    ).toMatchObject({
      configured: true,
      forcePathStyle: false,
      uploadTtlSeconds: 900,
      downloadTtlSeconds: 300,
    });
  });

  it('signs a POST policy that pins the key and content type and caps the size', async () => {
    const before = Date.now();
    const policy = await storage.createUploadPolicy({
      key,
      contentType: 'application/pdf',
      maxBytes: 10 * 1024 * 1024,
    });
    expect(policy.url).toBe(`${endpoint}/vet-test`);
    expect(policy.fields).toMatchObject({
      key,
      'Content-Type': 'application/pdf',
      bucket: 'vet-test',
    });
    expect(policy.fields['X-Amz-Signature']).toMatch(/^[0-9a-f]{64}$/);
    expect(policy.fields['X-Amz-Credential']).toMatch(
      /^test\/[0-9]{8}\/eu-north-1\/s3\/aws4_request$/,
    );
    expect(policy.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 600_000);

    const decoded = JSON.parse(
      Buffer.from(policy.fields.Policy ?? '', 'base64').toString('utf8'),
    ) as { expiration: string; conditions: unknown[] };
    expect(decoded.conditions).toContainEqual(['content-length-range', 1, 10 * 1024 * 1024]);
    expect(decoded.conditions).toContainEqual(['eq', '$Content-Type', 'application/pdf']);
    expect(decoded.conditions).toContainEqual({ key });
    expect(decoded.conditions).toContainEqual({ bucket: 'vet-test' });
    expect(new Date(decoded.expiration).getTime()).toBeGreaterThan(before + 590_000);
  });

  it('reads an object or answers undefined when there is none', async () => {
    expect(await storage.head(key)).toBeUndefined();
    objects.set(key, { contentType: 'application/pdf', size: 1234 });
    expect(await storage.head(key)).toEqual({ contentType: 'application/pdf', sizeBytes: 1234 });
    expect(requests.filter((line) => line === `HEAD ${key}`)).toHaveLength(2);
  });

  it("reads an object's bytes, refuses one over the cap, and answers undefined for none", async () => {
    const csvKey = 'catalog-imports/2026/12/01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8f.csv';
    expect(await storage.read(csvKey, 1024)).toBeUndefined();
    objects.set(csvKey, { contentType: 'text/csv', size: 12, body: 'id,name\n1,ع' });
    expect(Buffer.from((await storage.read(csvKey, 1024)) ?? []).toString('utf8')).toBe(
      'id,name\n1,ع',
    );
    await expect(storage.read(csvKey, 10)).rejects.toMatchObject({
      code: 'uploads.too_large',
      params: { maxBytes: 10 },
    });
    expect(requests.filter((line) => line === `GET ${csvKey}`)).toHaveLength(1);
  });

  it('signs a short-lived download link and deletes objects', async () => {
    const link = await storage.signedDownloadUrl(key);
    expect(link.url.startsWith(`${endpoint}/vet-test/${key}?`)).toBe(true);
    expect(link.url).toContain('X-Amz-Expires=120');
    expect(link.url).toContain('X-Amz-Signature=');
    expect(link.expiresAt.getTime()).toBeGreaterThan(Date.now() + 110_000);

    await storage.delete(key);
    expect(objects.has(key)).toBe(false);
    expect(requests).toContain(`DELETE ${key}`);
  });

  it('answers 503 uploads.storage_unavailable when the bucket fails', async () => {
    state.failing = true;
    const failure = await storage.head(key).catch((error: unknown) => error);
    state.failing = false;
    expect(failure).toBeInstanceOf(DomainError);
    expect(failure).toMatchObject({
      code: 'uploads.storage_unavailable',
      params: { retryAfterSeconds: 30 },
    });
  });

  it('answers 503 for everything while no bucket is configured', async () => {
    const storage = new UnavailableObjectStorage();
    await expect(storage.head()).rejects.toMatchObject({ code: 'uploads.storage_unavailable' });
    await expect(storage.createUploadPolicy()).rejects.toMatchObject({
      code: 'uploads.storage_unavailable',
    });
  });
});
