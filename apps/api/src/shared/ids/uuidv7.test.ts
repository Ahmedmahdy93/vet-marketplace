import { describe, expect, it } from 'vitest';
import { UUID_V7_PATTERN, uuidv7 } from './uuidv7.js';

describe('uuidv7', () => {
  it('has the version and variant bits of a v7 UUID', () => {
    for (let i = 0; i < 100; i++) expect(uuidv7()).toMatch(UUID_V7_PATTERN);
  });

  it('starts with the time, so later ids sort later', () => {
    const earlier = uuidv7(1_700_000_000_000);
    const later = uuidv7(1_700_000_000_001);
    expect(earlier < later).toBe(true);
    // The first 12 hex digits are the millisecond timestamp; these two differ only in the last one.
    expect(earlier.slice(0, 12)).toBe(later.slice(0, 12));
    expect(earlier.slice(12, 13)).not.toBe(later.slice(12, 13));
  });

  it('is unique', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uuidv7()));
    expect(ids.size).toBe(1000);
  });
});
