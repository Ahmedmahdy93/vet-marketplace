import { describe, expect, it } from 'vitest';
import { DEFAULT_JOB_OPTIONS, jobsConfig, redisOptions } from './config.js';

describe('redisOptions', () => {
  it('reads host, port, database and credentials from a redis URL', () => {
    expect(redisOptions('redis://user:p%40ss@cache.internal:6380/2')).toEqual({
      host: 'cache.internal',
      port: 6380,
      db: 2,
      username: 'user',
      password: 'p@ss',
      maxRetriesPerRequest: null,
    });
  });

  it('defaults the port and turns TLS on for rediss', () => {
    expect(redisOptions('rediss://cache.internal')).toEqual({
      host: 'cache.internal',
      port: 6379,
      maxRetriesPerRequest: null,
      tls: {},
    });
  });

  it('refuses other schemes', () => {
    expect(() => redisOptions('http://cache.internal')).toThrow('redis:// or rediss://');
  });
});

describe('jobsConfig', () => {
  it('defaults to a local Redis, the vet prefix and the retry policy of the architecture doc', () => {
    const config = jobsConfig({});
    expect(config.redis).toEqual({ host: 'localhost', port: 6379, maxRetriesPerRequest: null });
    expect(config.prefix).toBe('vet');
    expect(config.defaultJobOptions).toBe(DEFAULT_JOB_OPTIONS);
    expect(DEFAULT_JOB_OPTIONS).toEqual({
      attempts: 10,
      backoff: { type: 'exponential', delay: 5_000, jitter: 0.5 },
      removeOnComplete: { age: 7 * 24 * 60 * 60 },
      removeOnFail: { age: 30 * 24 * 60 * 60, count: 10_000 },
    });
  });

  it('takes the prefix from JOBS_PREFIX and refuses one that is not a key-safe name', () => {
    expect(jobsConfig({ JOBS_PREFIX: 'staging' }).prefix).toBe('staging');
    expect(() => jobsConfig({ JOBS_PREFIX: 'bad:prefix' })).toThrow();
  });
});
