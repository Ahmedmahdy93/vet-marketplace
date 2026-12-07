/**
 * `pnpm openapi`: writes the OpenAPI document of the whole app to apps/api/openapi.json.
 * Run it after adding or changing a route; the openapi test fails while the file is stale.
 */
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

// Set before the app module loads, so the generator prints nothing but its result.
process.env.LOG_LEVEL ??= 'silent';
const { createApp } = await import('../create-app.js');
const { OPENAPI_FILE, openApiDocument } = await import('./document.js');

const app = await createApp();
try {
  const document = openApiDocument(app);
  await writeFile(OPENAPI_FILE, `${JSON.stringify(document, null, 2)}\n`);
  execFileSync('pnpm', ['exec', 'prettier', '--log-level', 'warn', '--write', OPENAPI_FILE], {
    cwd: path.dirname(OPENAPI_FILE),
    stdio: 'inherit',
  });
  console.log(`Wrote ${path.relative(process.cwd(), OPENAPI_FILE)}`);
} finally {
  await app.close();
}
