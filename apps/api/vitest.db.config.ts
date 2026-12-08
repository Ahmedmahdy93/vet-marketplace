import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The DB_* variables come from the repository's .env when it exists; the environment wins.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

/**
 * Tests that need the migrated database (`pnpm --filter @vet/api test:db`). Each file copies it
 * from the template, so files run one at a time: PostgreSQL refuses to copy a database while
 * another session is connected to it.
 */
export default defineConfig({
  test: {
    env: { LOG_LEVEL: 'silent' },
    include: ['test/**/*.db.test.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    passWithNoTests: false,
  },
});
