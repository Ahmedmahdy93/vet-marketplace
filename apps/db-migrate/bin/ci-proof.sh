#!/usr/bin/env bash
# Proves the branch's changesets and their rollbacks against PostgreSQL 18, as the architecture doc asks:
#   1. bootstrap, empty every module schema, migrate with main's changelogs (if main has any)
#   2. tag, dump the schema
#   3. migrate with the branch's changelogs
#   4. roll back to the tag, dump again: the dumps must match
#   5. migrate again; every module must then be up to date
# The tag name is unique per run: Liquibase rolls back to the oldest row carrying a tag, so a tag
# left by an earlier run on the same database would make it roll back one changeset too many.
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

TAG="ci-base-$(date +%s)-$$"

echo "== bootstrap"
node bin/db.js bootstrap
echo "== empty every module schema"
node bin/db.js drop

if git cat-file -e "$BASE_REF:apps/db-migrate/modules/ORDER" 2>/dev/null; then
  echo "== migrate with $BASE_REF changelogs"
  mkdir -p "$WORK/base"
  # The ref's apps/db-migrate folder alone, since this script runs from inside that folder.
  # git archive takes paths relative to the current directory, so run it from the repo root.
  git -C "$(git rev-parse --show-toplevel)" archive "$BASE_REF:apps/db-migrate" | tar -x -C "$WORK/base"
  (cd "$WORK/base" && node bin/db.js migrate)
else
  echo "== $BASE_REF has no changelogs yet; starting from empty"
fi

echo "== tag + dump before"
node bin/db.js tag "$TAG"
dump "$WORK/before.sql"

echo "== migrate with branch changelogs"
node bin/db.js migrate

echo "== rollback to tag + dump after"
node bin/db.js rollback-to-tag "$TAG"
dump "$WORK/after.sql"

if ! diff -u "$WORK/before.sql" "$WORK/after.sql"; then
  echo "Rollback left the schema different from before the branch's changesets (see diff above)." >&2
  exit 1
fi
echo "Rollback restores the schema exactly."

echo "== migrate again"
node bin/db.js migrate
STATUS="$(node bin/db.js status)"
if [ "$(grep -c 'is up to date' <<<"$STATUS")" -ne "$(grep -c . modules/ORDER)" ]; then
  echo "Not every module is up to date after migrating twice:" >&2
  echo "$STATUS" >&2
  exit 1
fi
echo "Every module is up to date."
