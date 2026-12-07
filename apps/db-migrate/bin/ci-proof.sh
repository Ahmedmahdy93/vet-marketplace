#!/usr/bin/env bash
# Proves the branch's changesets and their rollbacks against PostgreSQL 18, as the architecture doc asks:
#   1. migrate from empty with main's changelogs (if main has any)
#   2. tag, dump the schema
#   3. migrate with the branch's changelogs
#   4. roll back to the tag, dump again: the dumps must match
#   5. migrate again
# Needs: DB_* env vars, Liquibase (LIQUIBASE_HOME), and PG_DUMP set to a pg_dump 18 command.
set -euo pipefail

cd "$(dirname "$0")/.."
BASE_REF="${BASE_REF:-origin/main}"
PG_DUMP="${PG_DUMP:-pg_dump}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

dump() {
  # Schema only, every module schema; comments and SET lines stripped so only objects and grants count.
  $PG_DUMP --schema-only --no-owner \
    $(sed 's/^/--schema=/' modules/ORDER | tr '\n' ' ') --schema=shared \
    | grep -vE '^(--|SET |SELECT pg_catalog\.set_config|\\restrict|\\unrestrict|$)' > "$1"
}

echo "== bootstrap"
node bin/db.js bootstrap

if git cat-file -e "$BASE_REF:apps/db-migrate/modules/ORDER" 2>/dev/null; then
  echo "== migrate with $BASE_REF changelogs"
  mkdir -p "$WORK/base"
  git archive "$BASE_REF" apps/db-migrate | tar -x -C "$WORK/base"
  (cd "$WORK/base/apps/db-migrate" && node bin/db.js migrate)
else
  echo "== $BASE_REF has no changelogs yet; starting from empty"
fi

echo "== tag + dump before"
node bin/db.js tag ci-base
dump "$WORK/before.sql"

echo "== migrate with branch changelogs"
node bin/db.js migrate

echo "== rollback to tag + dump after"
node bin/db.js rollback-to-tag ci-base
dump "$WORK/after.sql"

if ! diff -u "$WORK/before.sql" "$WORK/after.sql"; then
  echo "Rollback left the schema different from before the branch's changesets (see diff above)." >&2
  exit 1
fi
echo "Rollback restores the schema exactly."

echo "== migrate again"
node bin/db.js migrate
node bin/db.js status | grep -c 'is up to date' >/dev/null
