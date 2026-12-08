import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { generate, OUTPUT_FILE } from '../scripts/api-types.js';

it('src/lib/api/schema.d.ts matches apps/api/openapi.json (run: pnpm --filter @vet/web api:types)', async () => {
  const committed = await readFile(OUTPUT_FILE, 'utf8');
  expect(committed).toBe(await generate());
});
