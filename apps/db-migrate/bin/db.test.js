// @ts-check
import { describe, expect, it } from 'vitest';
import { scramVerifier } from './db.js';

describe('scramVerifier', () => {
  it('produces the shape PostgreSQL stores in pg_authid', () => {
    expect(scramVerifier('secret')).toMatch(
      /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*:[A-Za-z0-9+/]+=*$/,
    );
  });

  it('is deterministic for a fixed salt and differs by salt', () => {
    const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64');
    expect(scramVerifier('pencil', salt)).toBe(scramVerifier('pencil', salt));
    expect(scramVerifier('pencil')).not.toBe(scramVerifier('pencil'));
  });

  it('never contains the password itself', () => {
    expect(scramVerifier('hunter2')).not.toContain('hunter2');
  });
});
