# Vet supplies marketplace (working name)

The first online marketplace for veterinary supplies in Egypt: clinics, farms, shops and pet
owners buy from verified sellers and from our own stock, in Arabic first and in Egyptian pounds.

This repository is one **monorepo** holding every app and shared package. The plan and the
design live in three documents: the
[architecture](https://claude.ai/artifact/748ccmEqMYRQTtaaHHfUpi), the
[implementation plan](https://claude.ai/artifact/DDWDX3TLPBFG5F6bCGKSkF) and the
[design system](https://claude.ai/artifact/62w72Dgkvwj6MQfPEQfD3t).

## What's inside

| Path                       | What it is                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api`                 | NestJS backend: the `/v1` REST API (`src/main.ts`) and the background worker (`src/worker.ts`). One **modular monolith** with 15 business modules in `src/modules`.                                                      |
| `apps/db-migrate`          | Liquibase migrations: the bootstrap changelog (roles, schemas, extensions) and one changelog per module, with the runner CI uses to prove every changeset rolls back.                                                    |
| `apps/web`                 | Next.js web app, Arabic first (`/ar`, `/en`): the design system as Tailwind + shadcn/ui on Base UI, a typed API client generated from `apps/api/openapi.json`, error pages with support codes, the consent banner.       |
| `apps/infra`               | AWS CDK stacks and the deploy script (see `apps/infra/README.md`). Each app's Dockerfile sits next to it.                                                                                                                |
| `packages/money`           | Exact money in Egyptian pounds: `Money`, `Percent` and the formatter on big.js, the only place that library is allowed.                                                                                                  |
| `packages/contracts`       | Shared API contracts: the error catalog (`<module>.<reason>` codes with statuses and typed params), `DomainError`, and the RFC 9457 problem details shape. Later: the Zod request schemas the web and mobile apps share. |
| `packages/i18n`            | Languages (Arabic default, English), per-request language resolution, Arabic digit normalisation, and the ICU message files for error and UI text in both languages.                                                     |
| `packages/design-tokens`   | The design system as W3C DTCG token files; Style Dictionary builds them into the theme CSS the web app imports (palette, roles, radius, shadows, type styles).                                                           |
| `tools/eslint`             | Our own ESLint rule that keeps modules apart (see below).                                                                                                                                                                |
| `docker-compose.yml`       | PostgreSQL 18 and Redis for local development.                                                                                                                                                                           |
| `.github/workflows/ci.yml` | The checks every pull request must pass.                                                                                                                                                                                 |

## Getting started

Everything runs on your own computer: PostgreSQL, Redis and an S3 stand-in in Docker, and the API,
the worker and the web app with Node. The steps below are written for macOS; on Windows use WSL 2
with Docker Desktop and run them inside the Linux shell.

### 1. Install the tools (once)

- **Node.js 26**, the line `.nvmrc` pins: `brew install nvm`, then `nvm install` in this folder
  (or `brew install node@26`).
- **Docker Desktop** (or OrbStack), started before step 3.
- **Corepack**, which installs the pnpm version the repository pins. Node 25 and later no longer
  ship it, so: `npm install -g corepack && corepack enable`.
- Nothing else: Liquibase runs in Docker (`DB_RUNNER=docker`), so you need no Java.

### 2. Get the code and its packages

```bash
git clone https://github.com/Ahmedmahdy93/vet-marketplace.git && cd vet-marketplace
pnpm install
cp .env.example .env                    # local passwords, ports, the S3 stand-in, SMS/email to the console
echo 'DB_RUNNER=docker' >> .env         # run migrations in Docker
echo "AUTH_TOKEN_SECRET=$(openssl rand -base64 48)" >> .env   # sign-ins survive a restart
cp apps/web/.env.example apps/web/.env.local   # optional: the defaults point at the local API
```

Every script below reads the repository's `.env`; a variable already set in your shell wins.

### 3. Start the services and create the database

```bash
pnpm db:up          # PostgreSQL 18 on 5432, Redis on 6379, LocalStack S3 on 4566 (bucket vet-uploads-local)
pnpm db:migrate     # roles, schemas, tables and reference data (governorates, languages, switches)
pnpm build          # compile every package and app
```

`pnpm db:migrate` is safe to rerun after you pull new changesets. `pnpm db:reset` empties every
module and migrates again; `pnpm db:down` stops the containers (your data stays in a Docker volume).

### 4. Run the apps (three terminals)

```bash
pnpm --filter @vet/api start            # API on http://localhost:3000
pnpm --filter @vet/api start:worker     # events, audit log, search index, CSV jobs
pnpm --filter @vet/web dev              # web app on http://localhost:3001
```

After changing API code, run `pnpm --filter @vet/api build` and restart it (or keep
`pnpm --filter @vet/api exec tsc -p tsconfig.build.json --watch` running beside
`pnpm --filter @vet/api dev` and `dev:worker`, which restart on every compile). The web app
reloads by itself.

| Open                                    | What you see                                              |
| --------------------------------------- | --------------------------------------------------------- |
| http://localhost:3001/ar (or `/en`)     | The store, Arabic first                                   |
| http://localhost:3001/ar/sign-up        | Create an account (email and password)                    |
| http://localhost:3001/ar/admin          | Staff screens, once your account is staff (step 5)        |
| http://localhost:3000/v1/health         | `{"status":"ok"}` from the API                            |
| http://localhost:4566/vet-uploads-local | The local bucket's file list (uploaded images, documents) |

### 5. Make yourself staff and load data

There is no seed script on purpose: data goes in through the same use cases staff will use.

1. Sign up at `/ar/sign-up`, then make that account an admin (local only, connects as the
   database master):
   ```bash
   pnpm staff:grant you@example.com admin     # or ops; `none` takes the role away
   ```
   Sign out and in again so the new token carries the role.
2. **Catalog terms:** `/ar/admin/catalog`, open any term kind and press the launch terms button
   (categories, species, pack units and the rest from the spec's launch list).
3. **Products:** add them in `/ar/admin/catalog/products`, or import a CSV at
   `/ar/admin/catalog/imports` (download a template from the export links first). Product
   images upload straight to the local bucket.
4. **Switches and settings:** `/ar/admin/features` and `/ar/admin/settings`. SMS codes and
   password reset emails are printed in the API's terminal (`SMS_PROVIDER=console`,
   `EMAIL_PROVIDER=console`), so codes work without a provider.

Google and Apple sign-in need real client ids (`GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS` and the
web's `GOOGLE_CLIENT_ID`/`APPLE_CLIENT_ID`); without them the buttons stay hidden.

### 6. Run the tests

```bash
pnpm check                          # lint, type check, unit and HTTP tests, build (what CI runs)
pnpm format:check                   # CI also checks formatting
pnpm --filter @vet/api test:db      # database and event tests, needs the services from step 3
```

`test:db` copies the `vet` database for each file, so stop the API and the worker first
(PostgreSQL will not copy a database that has connections), and run `pnpm db:reset` first if you
changed data by hand.

### Trying a pull request that is not merged yet

```bash
git fetch origin && git switch feat/search   # for example: a stacked branch holds the PRs below it
pnpm install && pnpm db:migrate && pnpm build
```

Then restart the three apps. Going back to `main` leaves the newer tables in your database; run
`pnpm db:reset` on `main` if that gets in the way.

## Everyday commands

| Command                                      | What it does                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                 | Everything CI runs: lint, type check, tests and build, across all workspaces.                              |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | One kind of check. Turborepo caches results, so unchanged packages are skipped.                            |
| `pnpm format`                                | Rewrites files with Prettier. CI fails on unformatted files.                                               |
| `pnpm db:up` / `pnpm db:down`                | Start or stop the local database, Redis and the S3 stand-in.                                               |
| `pnpm staff:grant <email> admin\|ops\|none`  | Local only: make an existing account staff, or take the role away.                                         |
| `pnpm db:migrate`                            | Apply the Liquibase changelogs to the local database (see `apps/db-migrate/README.md`).                    |
| `pnpm --filter @vet/api db:types`            | Regenerate each module's table types from the migrated database. CI fails if they are stale.               |
| `pnpm --filter @vet/api test:db`             | The query layer and event tests, on a throwaway copy of your migrated local database and your local Redis. |
| `pnpm openapi`                               | Regenerate `apps/api/openapi.json` from the route schemas. A test fails while it is stale.                 |
| `pnpm --filter @vet/web api:types`           | Regenerate the web app's API types from `apps/api/openapi.json`. A test fails while they are stale.        |
| `pnpm --filter @vet/design-tokens build`     | Rebuild the theme CSS from the token files (runs as part of `pnpm build`).                                 |

## Deploying

Merging to `main` deploys to staging and a `v*` tag deploys to production, from the CI workflow:
it builds the API and migration images, runs the database migrations as one-off tasks, then
updates the services, which the ECS circuit breaker rolls back if they fail their health check.
The AWS stacks are CDK code in `apps/infra`; its README has the one-time account setup, how a
deploy runs, and the everyday commands (logs, a shell in a task, stopping staging).

## How the code is kept clean

**Modules own their data.** Each module in `apps/api/src/modules` owns one PostgreSQL schema.
Other code may use a module only through its `index.ts`, or by reacting to its events. This is
what lets a module become its own service later without a rewrite. The full rules and the list
of modules are in [`apps/api/src/modules/README.md`](apps/api/src/modules/README.md).

**The build enforces it.** `pnpm lint` fails when:

- code imports another module's internals instead of its `index.ts`;
- a layer points outwards (for example `domain/` importing `infrastructure/`);
- `domain/` or `application/` imports NestJS, Kysely, `pg`, Redis or BullMQ;
- anything calls `parseFloat`, uses implicit coercion such as `+text`, or imports big.js outside
  `packages/money` (money will never be a JavaScript float).

**Modules query only their own schema.** A module's `infrastructure/` code gets a
`ModuleDatabase<DB>` from `DatabaseModule.forModule('orders')`: a Kysely query builder fixed to
the module's schema and typed with `infrastructure/database.types.ts`, which
`pnpm --filter @vet/api db:types` generates from the migrated database (CI fails when the file is
stale). A query on another module's table does not compile, column names are camelCase in code
and snake_case in SQL, and `numeric` columns arrive as `DecimalString`, never as a number. A use
case runs inside `UnitOfWork.run()`: one transaction that commits on return, rolls back on throw,
and is joined by every module called inside it. A serialization failure, deadlock or lock timeout
reruns the work up to three times; a statement timeout, or a database that is down, answers 503
`common.service_unavailable` with `Retry-After`.

**Errors and languages are one contract.** Business code throws `new DomainError('offers.insufficient_stock', { available: 12 })`;
the API answers every error as RFC 9457 problem details (`application/problem+json`) with a
stable `code`, a `title` and `detail` in the request's language, the `requestId` as the support
code, and one `errors[]` entry per invalid field. The language comes from `?lang=`, then
`Accept-Language`, then Arabic. Request text is normalised first, so Arabic-Indic digits
validate like ASCII ones. Messages live in `packages/i18n/src/messages/{ar,en}.json`; a test
fails if a code has no message in either language.

**Every log line is JSON with the request id.** NestJS's `Logger` writes through pino
(`apps/api/src/shared/logging`). While a request is handled, every line carries `requestId`,
the same value as the response's `X-Request-Id` and a problem response's `requestId`, so a
support code finds everything that happened. Keys such as `password`, `otp`, `token`, `phone`,
`email` and `address` are redacted at any depth, request and response bodies and query strings
are never logged, and a failed query reaches the log as a `DatabaseQueryError` with only its
SQLSTATE, table and constraint. In a terminal the lines are coloured; set `LOG_LEVEL` and
`LOG_PRETTY` in `.env` to change that.

**Sentry sees failures, not people.** A 500, a statement timeout, a job that failed for good or
a process crash goes to Sentry (`apps/api/src/shared/sentry`) with the request id and the error
code as tags, and with every kind of personal data collection switched off: no user info,
cookies, headers, bodies, query strings, database query data or stack-frame variables. A
`DomainError` the client can act on is only logged. Nothing is sent unless `SENTRY_DSN` is set,
so local runs and tests never report. On an uncaught exception the process logs at fatal level,
gives Sentry two seconds to send, and exits so ECS starts a fresh task.

**The API contract is generated from the code.** `apps/api/openapi.json` is the OpenAPI 3.1
document for every route, built by `pnpm openapi` from the Zod schemas on the route decorators
(`@Body({ schema })`, `@Query({ schema })`) and the response schemas on
`@ApiOkResponse({ standardSchema })`; a test fails while the file is stale. Every operation gets
the `lang` parameter and problem details for every error, amounts use the shared `Money` schema
(a decimal string), and `ProblemDetails` is the error body. The typed clients of the web app and,
later, the mobile apps are generated from this file, so a route exists for them the moment it is
written.

**TypeScript is strict**, with the extra checks in `tsconfig.base.json` (for example
`noUncheckedIndexedAccess`, so reading `list[0]` forces you to handle "nothing there", much
like a Swift optional).

## Choices made in this scaffold

- **Node.js 26** instead of 22: 26 is the active long-term support line, and 22 reaches end of
  life on 30 April 2027, as the plan's decision table recommended.
- **TypeScript 6.0**, not 7.0: TypeScript 7 (the new native compiler) is out, but the ESLint
  type-aware rules do not support it yet. We move up once `typescript-eslint` does.
- **Our own boundary lint rule** instead of `eslint-plugin-boundaries`: about 120 lines, tested,
  and it says exactly what our architecture says, with error messages that name the fix.
- **pnpm 12 + Turborepo**: pnpm keeps each package's dependencies strict and installs fast;
  Turborepo runs tasks in the right order and caches them.
- **Vitest** for tests: it runs TypeScript and ES modules without extra setup.
