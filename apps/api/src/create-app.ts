import { type INestApplication, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Express } from 'express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { requestContext } from './shared/http/request-context.js';
import { securityHeaders } from './shared/http/security-headers.js';
import { trustProxyHops } from './shared/http/trust-proxy.js';

/**
 * Applies the HTTP setup that every route relies on. Shared by main.ts and the tests, so
 * both see the same app.
 */
export function configureApp(app: INestApplication): INestApplication {
  // Every log line, NestJS's own included, goes through pino with the request id.
  app.useLogger(app.get(Logger));
  app.flushLogs();
  // Behind the load balancer (and CloudFront or the web app), the visitor's address is in
  // X-Forwarded-For; the rate limits key on it.
  const express = app.getHttpAdapter().getInstance() as Express;
  const hops = trustProxyHops();
  if (hops > 0) express.set('trust proxy', hops);
  // Nothing tells a visitor what the API runs on.
  express.disable('x-powered-by');
  // Runs before anything else: request id, language and the response headers that go with them.
  app.use(requestContext);
  app.use(securityHeaders);
  // Every route lives under /v1 (for example /v1/health), so the web and the
  // later mobile apps can rely on a stable, versioned API.
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();
  return app;
}

export async function createApp(): Promise<INestApplication> {
  // Logs written before useLogger runs are kept and flushed through pino.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  return configureApp(app);
}
