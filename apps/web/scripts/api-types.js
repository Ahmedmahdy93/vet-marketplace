// Generates src/lib/api/schema.d.ts from apps/api/openapi.json (the API's generated contract).
//   pnpm --filter @vet/web api:types          writes the file
//   pnpm --filter @vet/web api:types --check  fails when the committed file is stale (CI, and test/api-types.test.ts)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

export const SPEC_FILE = new URL('../../api/openapi.json', import.meta.url);
export const OUTPUT_FILE = new URL('../src/lib/api/schema.d.ts', import.meta.url);

const HEADER = `// Generated from apps/api/openapi.json by scripts/api-types.js. Do not edit: run \`pnpm --filter @vet/web api:types\`.
`;

export async function generate() {
  const ast = await openapiTS(SPEC_FILE, { alphabetize: true });
  return HEADER + astToString(ast);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const expected = await generate();
  if (process.argv.includes('--check')) {
    const current = await readFile(OUTPUT_FILE, 'utf8').catch(() => '');
    if (current !== expected) {
      console.error(
        'apps/web/src/lib/api/schema.d.ts is out of date. Run: pnpm --filter @vet/web api:types',
      );
      process.exit(1);
    }
    console.log('schema.d.ts matches openapi.json');
  } else {
    await writeFile(OUTPUT_FILE, expected);
    console.log(`wrote ${fileURLToPath(OUTPUT_FILE)}`);
  }
}
