import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { databaseConfig, reportingDatabaseConfig } from './config.js';

describe('database config', () => {
  it('connects as app with the role timeouts and no TLS locally', () => {
    const config = databaseConfig('api', { DB_HOST: 'db', DB_APP_PASSWORD: 'x' });
    expect(config).toMatchObject({
      host: 'db',
      user: 'app',
      password: 'x',
      tls: undefined,
      statementTimeoutMs: 5_000,
      applicationName: 'api',
    });
    expect(databaseConfig('worker', {}).statementTimeoutMs).toBe(60_000);
  });

  it('reads the CA bundle that turns TLS on, and names the file when it is missing', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vet-ca-'));
    const file = path.join(dir, 'bundle.pem');
    writeFileSync(file, '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n');
    expect(databaseConfig('api', { DB_SSL_CA_FILE: file }).tls?.ca).toContain('BEGIN CERTIFICATE');
    expect(() => databaseConfig('api', { DB_SSL_CA_FILE: path.join(dir, 'none.pem') })).toThrow(
      /DB_SSL_CA_FILE: cannot read/,
    );
  });

  it('reads reports from the replica when one is named, else from the same server', () => {
    const env = { DB_HOST: 'primary', DB_PORT: '5432', DB_NAME: 'vet', DB_APP_PASSWORD: 'x' };
    expect(reportingDatabaseConfig('api', env)).toMatchObject({
      host: 'primary',
      port: 5432,
      database: 'vet',
      user: 'app',
      poolMax: 5,
      statementTimeoutMs: 5_000,
      applicationName: 'api-reports',
    });
    expect(
      reportingDatabaseConfig('api', {
        ...env,
        DB_REPORTING_HOST: 'replica',
        DB_REPORTING_PORT: '6432',
        DB_REPORTING_POOL_MAX: '3',
      }),
    ).toMatchObject({ host: 'replica', port: 6432, poolMax: 3, password: 'x' });
  });
});
