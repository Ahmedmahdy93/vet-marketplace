import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isModuleSchema, MODULE_SCHEMAS } from './module-schemas.js';

describe('MODULE_SCHEMAS', () => {
  it('lists the modules of apps/db-migrate/modules/ORDER, in order', () => {
    const order = readFileSync(
      fileURLToPath(new URL('../../../../db-migrate/modules/ORDER', import.meta.url)),
      'utf8',
    )
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect([...MODULE_SCHEMAS]).toEqual(order);
  });

  it('tells a module schema from any other name', () => {
    expect(isModuleSchema('orders')).toBe(true);
    expect(isModuleSchema('public')).toBe(false);
    expect(isModuleSchema('')).toBe(false);
  });
});
