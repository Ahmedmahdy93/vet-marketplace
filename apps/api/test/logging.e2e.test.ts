import 'reflect-metadata';
import { Controller, Get, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/create-app.js';
import { LOG_DESTINATION, REDACTED } from '../src/shared/logging/index.js';
import { Public } from '../src/shared/auth/index.js';

type App = Parameters<typeof request>[0];
type Line = Record<string, unknown> & { msg?: string; err?: Record<string, unknown> };

/** Routes that exist only in this test. */
@Public()
@Controller('probe')
class ProbeController {
  private readonly logger = new Logger(ProbeController.name);

  @Get('log')
  log(): Record<string, never> {
    this.logger.log({
      msg: 'user signed in',
      email: 'dina@clinic.example',
      phone: '01000000000',
      password: 'hunter2',
      profile: { address: '12 Tahrir St', token: 'abc' },
    });
    return {};
  }

  @Get('boom')
  boom(): never {
    throw new Error('connection to db failed: password=hunter2');
  }
}

describe('logging', () => {
  let app: INestApplication;
  const lines: Line[] = [];
  const server = (): App => app.getHttpServer() as App;
  const level = process.env.LOG_LEVEL;

  beforeAll(async () => {
    process.env.LOG_LEVEL = 'info';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    })
      .overrideProvider(LOG_DESTINATION)
      .useValue({
        write: (line: string) => {
          lines.push(JSON.parse(line) as Line);
        },
      })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ bufferLogs: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env.LOG_LEVEL = level;
  });

  const linesWith = (msg: string): Line[] => lines.filter((line) => line.msg === msg);

  it('writes JSON lines that carry the request id, the process and the class', async () => {
    const requestId = '4f2a1c3e-8b7d-4e6f-9a0b-1c2d3e4f5a6b';
    await request(server()).get('/v1/probe/log?lang=en&q=secret').set('X-Request-Id', requestId);

    const [line] = linesWith('user signed in');
    expect(line).toMatchObject({
      level: 30,
      process: 'api',
      context: 'ProbeController',
      requestId,
    });
    expect(line?.time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // Lines inside a request carry the id, not the request itself.
    expect(line).not.toHaveProperty('req');
  });

  it('redacts personal and secret fields, and never logs headers, bodies or query strings', async () => {
    await request(server())
      .get('/v1/probe/log?lang=en&q=secret')
      .set('Authorization', 'Bearer token-123')
      .set('Cookie', 'session=abc');

    const [line] = linesWith('user signed in');
    expect(line).toMatchObject({
      email: REDACTED,
      phone: REDACTED,
      password: REDACTED,
      profile: { address: REDACTED, token: REDACTED },
    });
    const [completed] = linesWith('GET /v1/probe/log 200');
    expect(completed).toMatchObject({
      req: { method: 'GET', path: '/v1/probe/log' },
      res: { statusCode: 200 },
    });
    expect(typeof completed?.responseTime).toBe('number');
    expect(completed?.requestId).toEqual(expect.any(String));
    expect(JSON.stringify(completed)).not.toMatch(/token-123|session=abc|secret|lang=en/);
  });

  it('logs a 500 at error level with the exception, and a client error at warn without it', async () => {
    await request(server()).get('/v1/probe/boom');
    const [failed] = linesWith('request failed').filter((line) => line.status === 500);
    expect(failed).toMatchObject({
      level: 50,
      code: 'common.internal_error',
      context: 'ProblemDetailsFilter',
    });
    expect(failed?.err?.message).toContain('connection to db failed');
    expect(typeof failed?.err?.stack).toBe('string');
    expect(linesWith('GET /v1/probe/boom 500')[0]?.level).toBe(50);

    await request(server()).get('/v1/nothing-here');
    const [notFound] = linesWith('request failed').filter((line) => line.status === 404);
    expect(notFound).toMatchObject({ level: 40, code: 'common.not_found' });
    expect(notFound).not.toHaveProperty('err');
    expect(linesWith('GET /v1/nothing-here 404')[0]?.level).toBe(40);
  });

  it('does not log the health check', async () => {
    const before = lines.length;
    await request(server()).get('/v1/health');
    expect(lines.slice(before).filter((line) => line.msg?.includes('/v1/health'))).toEqual([]);
  });
});
