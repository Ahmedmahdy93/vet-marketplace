import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubscriptionRegistry } from '../src/shared/events/index.js';
import { WorkerModule } from '../src/worker.module.js';
import { createTestDatabase, type TestDatabase } from './database/support.js';

/**
 * The worker wires every business module without the HTTP layer. A module that leaned on a
 * provider only AppModule imports would start fine in the API and crash the worker, and CI
 * starts no worker, so this test does.
 */
describe('worker module', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
  });

  afterAll(async () => {
    await database.drop();
  });

  it('starts with every business module and consumes audit events', async () => {
    const context = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    await context.init();
    try {
      const registry = context.get(SubscriptionRegistry);
      expect(registry.handlersFor('platform', 'platform.AuditRecorded').length).toBeGreaterThan(0);
      expect(
        registry.handlersFor('platform', 'organizations.AuditRecorded').length,
      ).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  });
});
