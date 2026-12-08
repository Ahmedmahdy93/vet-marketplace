import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { databaseConfig } from './config.js';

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
});
