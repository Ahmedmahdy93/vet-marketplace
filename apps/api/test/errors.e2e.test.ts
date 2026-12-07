import 'reflect-metadata';
import { Body, Controller, Get, type INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DomainError, type ProblemDetails } from '@vet/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/create-app.js';
import { UUID_V7_PATTERN } from '../src/shared/ids/uuidv7.js';
import { Public } from '../src/shared/auth/index.js';

type App = Parameters<typeof request>[0];

const CreateOrder = z.strictObject({
  name: z.string().min(2),
  quantity: z.number().int().min(1),
  phone: z
    .string()
    .regex(/^01[0-9]{9}$/)
    .optional(),
});

/** Routes that exist only in this test, to drive every branch of the error handling. */
@Public()
@Controller('examples')
class ExamplesController {
  @Post('orders')
  create(
    @Body({ schema: CreateOrder }) body: z.infer<typeof CreateOrder>,
  ): z.infer<typeof CreateOrder> {
    return body;
  }

  @Get('conflict')
  conflict(): never {
    throw new DomainError('common.version_conflict');
  }

  @Get('busy')
  busy(): never {
    throw new DomainError('common.service_unavailable', { retryAfterSeconds: 2 });
  }

  @Get('boom')
  boom(): never {
    throw new Error('connection to db failed: password=hunter2');
  }
}

describe('errors and languages', () => {
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const problem = (res: request.Response): ProblemDetails => res.body as ProblemDetails;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ExamplesController],
    }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('problem details', () => {
    it('answers an unknown route with 404 in Arabic by default', async () => {
      const res = await request(server()).get('/v1/nothing-here');
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(problem(res)).toEqual({
        type: '/problems/common.not_found',
        title: 'غير موجود',
        status: 404,
        detail: 'لم نعثر على ما طلبته.',
        code: 'common.not_found',
        requestId: expect.stringMatching(UUID_V7_PATTERN) as string,
      });
      expect(res.headers['x-request-id']).toBe(problem(res).requestId);
    });

    it('turns a DomainError into its catalog status and message', async () => {
      const res = await request(server()).get('/v1/examples/conflict?lang=en');
      expect(res.status).toBe(409);
      expect(problem(res).code).toBe('common.version_conflict');
      expect(problem(res).title).toBe('The data changed');
    });

    it('sends Retry-After with 503 and keeps the params', async () => {
      const res = await request(server()).get('/v1/examples/busy?lang=en');
      expect(res.status).toBe(503);
      expect(res.headers['retry-after']).toBe('2');
      expect(problem(res).params).toEqual({ retryAfterSeconds: 2 });
      expect(problem(res).detail).toBe('The service is busy. Try again in 2 seconds.');
    });

    it('hides everything about an unexpected error except the request id', async () => {
      const res = await request(server()).get('/v1/examples/boom?lang=en');
      expect(res.status).toBe(500);
      expect(problem(res).code).toBe('common.internal_error');
      expect(res.text).not.toContain('hunter2');
      expect(res.text).not.toContain('at ');
      expect(problem(res).requestId).toMatch(UUID_V7_PATTERN);
    });

    it('maps malformed JSON to 400 common.malformed_request', async () => {
      const res = await request(server())
        .post('/v1/examples/orders')
        .set('Content-Type', 'application/json')
        .send('{"name": ');
      expect(res.status).toBe(400);
      expect(problem(res).code).toBe('common.malformed_request');
    });
  });

  describe('request id', () => {
    it('keeps a client request id that is a UUID', async () => {
      const id = '4f2a1c3e-8b7d-4e6f-9a0b-1c2d3e4f5a6b';
      const res = await request(server()).get('/v1/health').set('X-Request-Id', id);
      expect(res.headers['x-request-id']).toBe(id);
    });

    it('replaces anything else with a fresh UUIDv7', async () => {
      for (const bad of ['ios-42.abc_7', 'not ok <script>', '']) {
        const res = await request(server()).get('/v1/health').set('X-Request-Id', bad);
        expect(res.headers['x-request-id']).toMatch(UUID_V7_PATTERN);
      }
    });
  });

  describe('language', () => {
    it('follows lang, then Accept-Language, then Arabic, and says which language it chose', async () => {
      const byQuery = await request(server()).get('/v1/x?lang=en').set('Accept-Language', 'ar');
      expect(byQuery.headers['content-language']).toBe('en');
      expect(byQuery.headers['cache-control']).toBeUndefined();

      const byHeader = await request(server())
        .get('/v1/x')
        .set('Accept-Language', 'en-US,ar;q=0.5');
      expect(byHeader.headers['content-language']).toBe('en');
      expect(byHeader.headers['cache-control']).toBe('private');
      expect(byHeader.headers.vary).toContain('Accept-Language');

      const regional = await request(server()).get('/v1/x').set('Accept-Language', 'ar-EG');
      expect(regional.headers['content-language']).toBe('ar');

      const unknownLang = await request(server()).get('/v1/x?lang=fr').set('Accept-Language', 'en');
      expect(unknownLang.headers['content-language']).toBe('en');

      const none = await request(server()).get('/v1/x');
      expect(none.headers['content-language']).toBe('ar');
    });
  });

  describe('validation', () => {
    it('lists every invalid field with a pointer, a reason and an Arabic message', async () => {
      const res = await request(server())
        .post('/v1/examples/orders')
        .send({ quantity: 0, extra: 1 });
      expect(res.status).toBe(422);
      const body = problem(res);
      expect(body.code).toBe('common.validation_failed');
      expect(body.params).toEqual({ count: 3 });
      expect(body.detail).toBe('توجد 3 حقول غير صالحة. راجع التفاصيل وحاول مرة أخرى.');
      expect(body.errors).toEqual([
        { pointer: '/name', code: 'validation.required', detail: 'هذا الحقل مطلوب.' },
        {
          pointer: '/quantity',
          code: 'validation.too_small',
          detail: 'القيمة أصغر من الحد الأدنى (1).',
          params: { minimum: 1 },
        },
        {
          pointer: '/extra',
          code: 'validation.unrecognized_key',
          detail: 'الحقل «extra» غير معروف.',
          params: { key: 'extra' },
        },
      ]);
    });

    it('speaks English when asked', async () => {
      const res = await request(server())
        .post('/v1/examples/orders?lang=en')
        .send({ name: 'A', quantity: 'many' });
      expect(res.status).toBe(422);
      expect(problem(res).detail).toBe('2 fields are invalid. Review the details and try again.');
      expect(problem(res).errors).toEqual([
        {
          pointer: '/name',
          code: 'validation.too_small',
          detail: 'Must be at least 2.',
          params: { minimum: 2 },
        },
        {
          pointer: '/quantity',
          code: 'validation.invalid_type',
          detail: 'Expected a number.',
          params: { expected: 'number' },
        },
      ]);
    });

    it('normalises Arabic-Indic digits before validating', async () => {
      const res = await request(server())
        .post('/v1/examples/orders')
        .send({ name: 'عيادة النيل', quantity: 3, phone: '٠١٠١٢٣٤٥٦٧٨' });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ name: 'عيادة النيل', quantity: 3, phone: '01012345678' });
    });
  });

  describe('rate limit', () => {
    it('answers the 101st request in a minute with 429 and Retry-After', async () => {
      const agent = request(server());
      const hit = () =>
        agent.get('/v1/examples/conflict?lang=en').set('X-Forwarded-For', '203.0.113.9');
      let last = await hit();
      for (let i = 1; i < 101; i++) last = await hit();
      expect(last.status).toBe(429);
      expect(last.headers['retry-after']).toMatch(/^\d+$/);
      expect(problem(last).code).toBe('common.rate_limited');
      expect(problem(last).detail).toMatch(/^You sent too many requests/);
    });
  });
});
