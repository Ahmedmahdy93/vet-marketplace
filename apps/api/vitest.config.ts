import { defineConfig } from 'vitest/config';

/** Unit and HTTP tests: no database. The *.db.test.ts files run through vitest.db.config.ts. */
export default defineConfig({
  test: {
    env: { LOG_LEVEL: 'silent' },
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.db.test.ts'],
  },
});
