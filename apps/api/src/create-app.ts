import { type INestApplication, type LogLevel, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

/** Builds the HTTP app. Shared by main.ts and the tests so both see the same setup. */
export async function createApp(
  options: { logger?: false | LogLevel[] } = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, {
    logger: options.logger ?? ['log', 'warn', 'error'],
  });
  // Every route lives under /v1 (for example /v1/health), so the web and the
  // later mobile apps can rely on a stable, versioned API.
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();
  return app;
}
