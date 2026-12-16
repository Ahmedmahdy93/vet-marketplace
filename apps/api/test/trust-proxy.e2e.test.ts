import 'reflect-metadata';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/create-app.js';
import { Public } from '../src/shared/auth/index.js';

type App = Parameters<typeof request>[0];

/** A route under the default rate limit (the health route is exempt from it). */
@Public()
@Controller('probe')
class ProbeController {
  @Get('ping')
  ping(): { ok: true } {
    return { ok: true };
  }
}

describe('behind two proxies (TRUST_PROXY_HOPS=2)', () => {
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    process.env.TRUST_PROXY_HOPS = '2';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    delete process.env.TRUST_PROXY_HOPS;
    await app.close();
  });

  it('rate-limits by the visitor address two hops back, whatever the visitor put in front of it', async () => {
    const agent = request(server());
    const hit = async (forwardedFor: string): Promise<number> =>
      (await agent.get('/v1/probe/ping').set('X-Forwarded-For', forwardedFor)).status;
    // CloudFront appended the visitor (203.0.113.9), the load balancer appended CloudFront.
    for (let i = 0; i < 100; i++) expect(await hit('203.0.113.9, 198.51.100.1')).toBe(200);
    expect(await hit('203.0.113.9, 198.51.100.1')).toBe(429);
    // The same visitor through another CloudFront address, or after writing an address of their own.
    expect(await hit('203.0.113.9, 198.51.100.2')).toBe(429);
    expect(await hit('10.0.0.1, 203.0.113.9, 198.51.100.1')).toBe(429);
    // Another visitor is not affected.
    expect(await hit('203.0.113.10, 198.51.100.1')).toBe(200);
  });
});
