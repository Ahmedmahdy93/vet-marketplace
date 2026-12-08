import { type INestApplication, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { requestContext } from './shared/http/request-context.js';

/**
 * Applies the HTTP setup that every route relies on. Shared by main.ts and the tests, so
 * both see the same app.
 */
export function configureApp(app: INestApplication): INestApplication {
  // Every log line, NestJS's own included, goes through pino with the request id.
  app.useLogger(app.get(Logger));
  app.flushLogs();
  // Runs before anything else: request id, language and the response headers that go with them.
  app.use(requestContext);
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
