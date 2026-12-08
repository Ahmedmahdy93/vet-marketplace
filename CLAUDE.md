# Notes for Claude

- Monorepo: pnpm 12 workspaces + Turborepo. Node 26 (`.nvmrc`). TypeScript 6.0 strict (not 7: typescript-eslint supports `<6.1`).
- Run `pnpm check` before pushing; CI also runs `pnpm format:check`.
- Backend is a NestJS 12 modular monolith in `apps/api` (ES modules: relative imports end in `.js`).
- Module rules live in `apps/api/src/modules/README.md` and are enforced by `tools/eslint/module-boundaries.js` plus `no-restricted-imports` in `eslint.config.js`. Never weaken them to make code pass; restructure instead.
- Money: never JavaScript numbers or floats. Exact decimals via `packages/money` (big.js), decimal strings in JSON.
- Egypt only, Egyptian pounds only, Arabic first (RTL). No country or currency layer.
- Errors: throw `DomainError(code, params)` from `@vet/contracts`; add codes to `packages/contracts/src/errors/<module>.ts` and their `title`/`detail` ICU messages to both `packages/i18n/src/messages/*.json` (a test enforces it). Never throw NestJS HttpExceptions from business code. Request schemas are `z.strictObject` passed as `@Body({ schema })`.
- Every API response is Arabic unless `?lang=` or `Accept-Language` says English. Counts in messages go through ICU `plural` (Arabic has six forms).
- Database: a module's `infrastructure/` queries through `ModuleDatabase<DB>` (from `DatabaseModule.forModule('<schema>')`, `DB` = its generated `infrastructure/database.types.ts`; run `pnpm --filter @vet/api db:types` after a migration, CI diffs the files). Use cases run in `UnitOfWork.run()` (token `UNIT_OF_WORK`, port in `apps/api/src/shared/database/unit-of-work.ts`): one transaction, rerun on 40001/40P01/55P03, 503 on timeouts, so call no provider inside it. Never `setTypeParser`: numeric and bigint stay strings. Database tests are `test/**/*.db.test.ts`, run with `pnpm --filter @vet/api test:db` against a migrated database.
- Logging: inject NestJS `Logger` (it is routed to pino); log objects like `{ msg, orderId }`, never request bodies, personal data or secrets (pino redacts the keys in `apps/api/src/shared/logging/pino-options.ts`, add new ones there). Every line in a request carries `requestId`. Database errors are `DatabaseQueryError` (SQLSTATE, table, constraint only).
- Sentry: never call it directly; the filter reports 500s and statement timeouts through the `ErrorReporter` port (`ERROR_REPORTER` in `apps/api/src/shared/sentry`), which tests replace with a fake. Personal data collection is off in `sentry-options.ts`; keep it that way.
- Source of truth for design: the architecture doc and implementation plan linked in README.md.
