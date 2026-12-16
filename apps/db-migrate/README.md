# @vet/db-migrate

The database schema is versioned with [Liquibase](https://docs.liquibase.com/) Community 5,
as plain SQL files that each carry their own rollback. This folder holds the changelogs, the
runner that applies them in order, and a lint that keeps them to the rules in the architecture
doc (section "Database versioning and migrations").

## Layout

```
bootstrap/                 run once per database as the master role: extensions, roles,
  changelog.yaml           schemas and the shared money domains. Tracking tables in `public`.
  changes/<stamp>_<slug>.sql
modules/ORDER              the fixed order modules are migrated in
modules/<module>/          one changelog per module, run as `migrator`, tracking tables
  changelog.yaml           inside the module's own schema (a split-out service keeps its history)
  changes/<stamp>_<slug>.sql
bin/db.js                  the runner (pnpm db:migrate and friends)
bin/lint.js, lint/         the changelog lint and its tests
Dockerfile                 Liquibase 5 + PostgreSQL driver + changelogs, for deploys and compose
```

## Commands (from the repository root)

| Command                         | What it does                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `pnpm db:up`                    | Start PostgreSQL 18, Redis and the S3 stand-in in Docker.                                                             |
| `pnpm db:migrate`               | Bootstrap as the master, set the `migrator`, `app` and `metabase` passwords, then update every module. Safe to rerun. |
| `pnpm db migrate-modules`       | Update every module only, as `migrator`: what the deploy's `db-migrate` task runs after `bootstrap`.                  |
| `pnpm db:status`                | List pending changesets per module.                                                                                   |
| `pnpm db:rollback <module> <n>` | Roll back the last n changesets of one module.                                                                        |
| `pnpm db:reset`                 | Drop everything in every module schema and migrate again (bootstrap stays).                                           |
| `pnpm db:new <module> <slug>`   | Create `modules/<module>/changes/<now>_<slug>.sql` and list it in the changelog.                                      |
| `pnpm db:lint`                  | Check every changelog against the rules below. CI runs it.                                                            |

The runner reads `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_MASTER_USER`, `DB_MASTER_PASSWORD`,
`DB_MIGRATOR_PASSWORD` and `DB_APP_PASSWORD` from the environment (`.env.example` has local
values), and `DB_METABASE_PASSWORD` when it is set (without it the `metabase` role has no
password and cannot sign in). It needs Liquibase on your `PATH` or in `LIQUIBASE_HOME` (Java 21 required). Or set
`DB_RUNNER=docker` and it runs Liquibase inside the compose image instead, so nothing but
Docker is needed on your machine.

Passwords never appear in a changeset: that would change its checksum per environment.
The runner sends them after the bootstrap as SCRAM-SHA-256 verifiers, the hashed form
PostgreSQL stores, so the plain text stays out of logs.

## Roles

| Role                                          | Login | Rights                                                                                                                                                                           |
| --------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| master (`vet` locally, the RDS master on AWS) | yes   | Runs the bootstrap only: creates roles, schemas, extensions and the shared domains.                                                                                              |
| `migrator`                                    | yes   | Owns the module schemas and runs their changelogs. `lock_timeout = 5s`, so a blocked `ALTER TABLE` fails fast.                                                                   |
| `<module>_rw`                                 | no    | `USAGE` on its schema plus the table grants its changesets give. Ready for a split-out service.                                                                                  |
| `app`                                         | yes   | Member of every `<module>_rw`: the API and the worker. No DDL.                                                                                                                   |
| `metabase`                                    | yes   | Owns the `metabase` database (Metabase's own settings). Here: `USAGE` on `analytics` and `SELECT` on its views, nothing else; read-only transactions, `statement_timeout = 30s`. |

On AWS the master is not a superuser. Since PostgreSQL 16 a role with `CREATEROLE` gets, on a role
it creates, only the membership options that `createrole_self_grant` names, and the master needs
`migrator`'s privileges to grant rights on the schemas `migrator` owns (and `metabase`'s to manage
the database `metabase` owns). So the bootstrap creates both with
`SET createrole_self_grant = 'set, inherit'` (`202612071650_master_inherits_migrator.sql`, which
runs before the roles changeset, and `202612162330_metabase.sql`). CI migrates a second database
as a master with only `CREATEDB CREATEROLE`, as on RDS, so this stays true.

A new view in `analytics` gets `GRANT SELECT ON analytics.<view> TO metabase` in the same
changeset; `apps/api/test/analytics/metabase.db.test.ts` checks the role reads every view and no
table.

## Writing a changeset

```sql
--liquibase formatted sql logicalFilePath:orders/202701151030_add_orders.sql

--changeset mahdy:202701151030-1
--comment: Orders and their lines, frozen at checkout (see Order line snapshot).
CREATE TABLE orders.orders (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  total_due shared.money_amount NOT NULL CHECK (total_due >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON orders.orders TO orders_rw;
--rollback DROP TABLE orders.orders;
```

Rules the lint enforces:

- File name `<yyyymmddhhmm>_<snake_case>.sql`; first line declares `logicalFilePath:<module>/<file>`;
  changeset ids are `<author>:<stamp>-<n>` with the file's stamp and n counting from 1.
- Every changeset has a `--comment:` and `--rollback` lines. `--rollback empty` only for an
  idempotent data fix that says so in its comment.
- No `context`, `labels`, `runOnChange` or `validCheckSum`: every environment gets every changeset,
  and a fix is a new changeset. Merged files are never edited (CI checks `git diff` against main).
- A module changeset touches only its own schema and `shared.*` types; roles, schemas and
  extensions belong to the bootstrap.
- An index on an existing table gets its own `runInTransaction:false` changeset:
  `SET lock_timeout = '10min'`, `DROP INDEX CONCURRENTLY IF EXISTS`, `CREATE INDEX CONCURRENTLY`,
  `RESET lock_timeout`.

Zero-downtime rules (expand first, contract a release later, `NOT VALID` constraints, batched
backfills) are in the architecture doc and are reviewed by hand for now.

## Personal-data registry

Each module lists every column whose name suggests personal data (name, phone, email, address,
tax number, password, ...) in `modules/<module>/personal-data.yaml`, with what erasure does to
it: `clear` (the value goes when the person's account is erased), `keep` (stays as long as tax
law requires; say why in a `note`) or `none` (not about a person, such as a governorate's name;
say so in a `note`). `lint/personal-data-columns.sql` finds such columns in the migrated database
and `bin/personal-data-check.js` compares them with the files, so CI fails when a new column is
not listed or a listed one is gone:

```sh
psql -At -f apps/db-migrate/lint/personal-data-columns.sql | node apps/db-migrate/bin/personal-data-check.js
```

## What CI proves

The `database` job starts PostgreSQL 18, migrates from empty with main's changelogs, tags,
dumps the schema, applies the branch's changelogs, rolls back to the tag, dumps again, and
fails if the two dumps differ. Then it migrates once more. That is how every rollback is known
to work before it is merged.

On the migrated database it then checks three more things: no column stores money as a float or
a bare `numeric` (`lint/column-types.sql`; amounts use `shared.money_amount`, rates
`shared.percent`), the committed Kysely table types in `apps/api` match the schema
(`pnpm --filter @vet/api db:types` regenerates them), and the query layer tests pass
(`pnpm --filter @vet/api test:db`).
