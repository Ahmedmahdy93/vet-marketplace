import type { DefaultJobOptions, RedisOptions } from 'bullmq';
import { z } from 'zod';

export const JOBS_CONFIG = Symbol('JobsConfig');

const DAY = 24 * 60 * 60;

/**
 * The "External providers and jobs" table of the architecture doc: 10 attempts, exponential
 * from 5 s with jitter (about 40 minutes in all), completed jobs kept 7 days, failed ones 30
 * days (at most 10,000) so they can be replayed from Bull Board.
 */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 10,
  backoff: { type: 'exponential', delay: 5_000, jitter: 0.5 },
  removeOnComplete: { age: 7 * DAY },
  removeOnFail: { age: 30 * DAY, count: 10_000 },
};

const envSchema = z.object({
  REDIS_URL: z.string().default('redis://localhost:6379'),
  // Namespaces every key, so one Redis can serve several deployments or test runs.
  JOBS_PREFIX: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .default('vet'),
});

export interface JobsConfig {
  readonly redis: RedisOptions;
  readonly prefix: string;
  readonly defaultJobOptions: DefaultJobOptions;
}

export interface JobsOverrides {
  /** Tests give each run its own, so parallel runs share one Redis. */
  readonly prefix?: string;
  /** Tests shorten the backoff; production keeps DEFAULT_JOB_OPTIONS. */
  readonly defaultJobOptions?: DefaultJobOptions;
}

export function jobsConfig(
  env: NodeJS.ProcessEnv = process.env,
  overrides: JobsOverrides = {},
): JobsConfig {
  const parsed = envSchema.parse(env);
  return {
    redis: redisOptions(parsed.REDIS_URL),
    prefix: overrides.prefix ?? parsed.JOBS_PREFIX,
    defaultJobOptions: overrides.defaultJobOptions ?? DEFAULT_JOB_OPTIONS,
  };
}

/** Connection options from a redis:// or rediss:// URL. rediss turns TLS on (ElastiCache in-transit encryption). */
export function redisOptions(url: string): RedisOptions {
  const parsed = new URL(url);
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must start with redis:// or rediss://');
  }
  const options: RedisOptions = {
    host: parsed.hostname,
    port: parsed.port === '' ? 6379 : Number.parseInt(parsed.port, 10),
    // BullMQ's blocking commands must wait as long as they need to.
    maxRetriesPerRequest: null,
  };
  if (parsed.username !== '') options.username = decodeURIComponent(parsed.username);
  if (parsed.password !== '') options.password = decodeURIComponent(parsed.password);
  const db = parsed.pathname.replace(/^\//, '');
  if (db !== '') options.db = Number.parseInt(db, 10);
  if (parsed.protocol === 'rediss:') options.tls = {};
  return options;
}
