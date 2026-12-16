import type { OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import type { ViewCounter } from '../application/ports.js';
import { MAX_COUNTED_PRODUCTS, type ViewBatch } from '../domain/browsing.js';

/** A day's counter lives three days, so a sealed one is never older than the flush can reach. */
const COUNTER_TTL_SECONDS = 3 * 24 * 60 * 60;

/**
 * Adds one view unless the counter already holds MAX_COUNTED_PRODUCTS other products: a flood of
 * made-up ids cannot grow it without end. KEYS: the day's hash. ARGV: product id, cap, TTL.
 */
const INCREMENT = `
if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 1 or redis.call('HLEN', KEYS[1]) < tonumber(ARGV[2]) then
  redis.call('HINCRBY', KEYS[1], ARGV[1], 1)
  redis.call('EXPIRE', KEYS[1], ARGV[3])
  return 1
end
return 0
`;

/**
 * Seals a day's counter: renames it under its flush id (keeping its time to live) and lists it
 * as pending, in one step, so a view counted meanwhile starts a new counter.
 * KEYS: the day's hash, the sealed name, the pending set.
 */
const SEAL = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
redis.call('RENAME', KEYS[1], KEYS[2])
redis.call('SADD', KEYS[3], KEYS[2])
return 1
`;

/** Where Redis is: the jobs' connection settings, without the ones BullMQ needs for itself. */
export interface RedisConnection {
  readonly host?: string | undefined;
  readonly port?: number | undefined;
  readonly username?: string | undefined;
  readonly password?: string | undefined;
  readonly db?: number | undefined;
  readonly tls?: object | undefined;
}

interface CounterCommands {
  countView(dayKey: string, productId: string, cap: number, ttl: number): Promise<number>;
  sealCounter(dayKey: string, sealedKey: string, pendingKey: string): Promise<number>;
}

/**
 * The product-view counters in Redis (architecture doc, "Analytics": it sums views in Redis
 * before writing daily rows). Keys share the `{views}` hash tag, so the scripts stay valid on a
 * clustered Redis: `<prefix>:{views}:day:<yyyy-mm-dd>` (product id → views),
 * `<prefix>:{views}:sealed:<yyyy-mm-dd>:<flush id>` once sealed, and the set
 * `<prefix>:{views}:pending` of sealed counters the database does not have yet. Commands give up
 * after a second, so a slow Redis never holds a beacon.
 */
export class RedisViewCounter implements ViewCounter, OnModuleDestroy {
  private readonly redis: Redis & CounterCommands;
  private readonly base: string;

  constructor(connection: RedisConnection, prefix: string) {
    this.redis = new Redis({
      ...(connection.host !== undefined && { host: connection.host }),
      ...(connection.port !== undefined && { port: connection.port }),
      ...(connection.username !== undefined && { username: connection.username }),
      ...(connection.password !== undefined && { password: connection.password }),
      ...(connection.db !== undefined && { db: connection.db }),
      ...(connection.tls !== undefined && { tls: connection.tls }),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      commandTimeout: 1_000,
      connectionName: 'view-counter',
    }) as Redis & CounterCommands;
    this.redis.defineCommand('countView', { numberOfKeys: 1, lua: INCREMENT });
    this.redis.defineCommand('sealCounter', { numberOfKeys: 3, lua: SEAL });
    this.base = `${prefix}:{views}`;
  }

  async increment(day: string, productId: string): Promise<void> {
    await this.redis.countView(
      this.dayKey(day),
      productId,
      MAX_COUNTED_PRODUCTS,
      COUNTER_TTL_SECONDS,
    );
  }

  async seal(days: readonly string[]): Promise<void> {
    for (const day of days) {
      await this.redis.sealCounter(
        this.dayKey(day),
        `${this.base}:sealed:${day}:${uuidv7()}`,
        this.pendingKey(),
      );
    }
  }

  async sealed(): Promise<readonly ViewBatch[]> {
    const keys = await this.redis.smembers(this.pendingKey());
    const batches: ViewBatch[] = [];
    for (const key of keys.sort()) {
      const match = /:sealed:(\d{4}-\d{2}-\d{2}):([0-9a-f-]{36})$/u.exec(key);
      const fields = await this.redis.hgetall(key);
      const [, day, flushId] = match ?? [];
      if (day === undefined || flushId === undefined || Object.keys(fields).length === 0) {
        // Expired, or not ours: nothing left to add.
        await this.redis.srem(this.pendingKey(), key);
        continue;
      }
      const views = new Map<string, number>();
      for (const [productId, count] of Object.entries(fields)) {
        const value = Number.parseInt(count, 10);
        if (Number.isSafeInteger(value) && value > 0) views.set(productId, value);
      }
      batches.push({ flushId, day, views });
    }
    return batches;
  }

  async release(batch: ViewBatch): Promise<void> {
    const key = `${this.base}:sealed:${batch.day}:${batch.flushId}`;
    await this.redis.multi().del(key).srem(this.pendingKey(), key).exec();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis.status === 'wait' || this.redis.status === 'end') {
      this.redis.disconnect();
      return;
    }
    await this.redis.quit().catch(() => {
      this.redis.disconnect();
    });
  }

  private dayKey(day: string): string {
    return `${this.base}:day:${day}`;
  }

  private pendingKey(): string {
    return `${this.base}:pending`;
  }
}
