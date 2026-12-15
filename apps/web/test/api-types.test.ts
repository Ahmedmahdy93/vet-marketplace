import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { generate, OUTPUT_FILE } from '../scripts/api-types.js';

// Generating the types from the whole API description takes a few seconds once
// every package's tests run side by side, so this test gets more than the
// default five.
const GENERATE_TIMEOUT_MS = 30_000;

it(
  'src/lib/api/schema.d.ts matches apps/api/openapi.json (run: pnpm --filter @vet/web api:types)',
  async () => {
    const committed = await readFile(OUTPUT_FILE, 'utf8');
    expect(committed).toBe(await generate());
  },
  GENERATE_TIMEOUT_MS,
);
