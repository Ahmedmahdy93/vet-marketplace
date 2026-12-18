# @vet/metabase

Staff read the owner metrics in [Metabase](https://www.metabase.com/) (architecture doc,
"Analytics"). It runs in production and on your machine only: staging has no Metabase, and its
reports come from the API. This folder holds the image pin, the questions as SQL files and the
command that puts them on a Metabase.

## What Metabase may read

Metabase signs in to PostgreSQL as the `metabase` role (bootstrap changeset
`apps/db-migrate/bootstrap/changes/202612162330_metabase.sql`):

- It owns the `metabase` database, where Metabase keeps its own settings, users, questions and
  dashboards. Only `metabase` may connect to it.
- In `vet` it has `USAGE` on the `analytics` schema and `SELECT` on its views, nothing else: no
  table, no other schema, no writes. Its transactions there are read-only, a query stops after 30
  seconds and an idle transaction after 60.
- In production it reads the read replica, like the store reports.

The views are the metrics of `apps/api/src/modules/README.md` ("Analytics"): `seller_daily`,
`platform_daily`, `commission_monthly`, `settlements`, `product_sales_daily`, `sales_lines` (one row
per order line, to count each order once across products or categories), `region_sales_daily`,
`order_outcomes_daily`, `claims_daily`, `buyer_months`, `buyer_retention`, `reorder_rate_monthly`,
`product_views_daily`, `search_terms_daily` and `revenue_by_channel_monthly`, plus three that give
names (Arabic first, then English): `seller_labels`, `product_labels` (with `survivor_id`, the
product a merged duplicate went into, followed to the end of the chain) and `category_labels`. Governorates stay ISO codes
(`EG-C` is Cairo, `EG-ALX` Alexandria).

A new analytics view gets `GRANT SELECT ON analytics.<view> TO metabase` in its own changeset.
`apps/api/test/analytics/metabase.db.test.ts` fails when the role cannot read a view or can read
anything else.

## The owner metrics

Each question is one file in `questions/`, named `NN_slug.sql`; the dashboard "Owner metrics" shows
them in the order of their numbers. A header of `-- key: value` lines says how:

```sql
-- name: GMV and net sales by day (EGP)
-- description: GMV on the day store orders were placed and net sales on the day they closed, the last 90 Cairo days.
-- display: line
-- size: 12x6
-- x: Day
-- y: GMV, Net sales
SELECT day AS "Day", round(gmv, 2) AS "GMV", round(net_sales, 2) AS "Net sales"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 90
ORDER BY day;
```

- `name` (unique) and `description` are what staff read. `display` is `scalar` (one number),
  `line`, `bar`, `row` (horizontal bars) or `table`.
- `size` is `<width>x<height>` on Metabase's 24-column grid (defaults: scalar 6x3, line and bar
  12x6, row and table 12x8). Cards fill the grid left to right in file order and every row must add
  up to 24 columns, so the dashboard has no holes (a test checks).
- Charts name their `x` column and their `y` columns (comma-separated) exactly as the query's
  quoted aliases. Scalars and tables take neither.
- One `SELECT` over `analytics.` views only, without a `;` inside. Give columns readable quoted
  names, write months as `to_char(month, 'YYYY-MM')` and today in Cairo as
  `(now() AT TIME ZONE 'Africa/Cairo')::date`. Amounts are Egyptian pounds.

`pnpm --filter @vet/metabase test` checks the files and the layout without a database;
`apps/api/test/analytics/metabase.db.test.ts` runs every file as the `metabase` role on a migrated
database. To add a question, write the file (renumber the ones after it if it belongs in between),
run both, and provision.

## Running it locally

1. Copy `DB_METABASE_PASSWORD` and the `REPORTS_DB_*` lines from `.env.example` into your `.env`
   if they are not there yet.
2. `pnpm db:up`, then `pnpm db:migrate` (it sets the `metabase` role's password).
3. `pnpm metabase:up` starts Metabase on http://localhost:3030. The first start takes a minute or
   two while Metabase builds its settings database.
4. Open it and go through its setup: create your admin account and skip adding data.
5. Admin settings > Authentication > API keys: create a key in the Administrators group and put it
   in `.env` as `METABASE_API_KEY` (or put your admin email and password in `METABASE_USER` and
   `METABASE_PASSWORD`).
6. `pnpm metabase:provision`. It adds the "Marketplace" connection (the compose database as the
   `metabase` role, only the `analytics` schema), the "Owner metrics" collection, a question per
   file and the dashboard. Run it again after changing a file.

The numbers are your local database's: with no orders the dashboard shows zeros and empty tables.
`docker compose --profile metabase stop metabase` stops it; its settings stay in the `metabase`
database.

## Production

After the first deploy with Metabase (`apps/infra/README.md`, "Metabase"), open its address and
sign in with Google as yourself: the staff gate lets your address (`METABASE_ADMIN_EMAIL`) through.
Finish Metabase's setup with that same address (the admin account, a strong password, skip adding
data) and create an API key in the Administrators group. Keep the key in your password manager:
it is stored nowhere in AWS or GitHub.

### Who signs in

Two locks stand in front of the owner metrics: the staff gate at the load balancer, which knows
your address, the addresses in `METABASE_STAFF_EMAILS` and, once set, the Workspace domain
(`apps/infra/README.md`), and then Metabase's own sign-in, where each person needs an account.
Everyone uses Metabase's "Sign in with Google" button; nobody needs a Metabase password but you.

- Personal Google accounts (now): after the address is on the list and deployed, an administrator
  adds the person in Metabase (Admin settings, People, Invite someone, with their Google address).
  Metabase has no mail server here, so it sends nothing and shows a temporary password: ignore it
  and tell the person to open Metabase's address and sign in with Google.
- A Google Workspace domain (later, `METABASE_STAFF_DOMAIN`): the gate lets through the accounts
  the Workspace manages for the domain (not a personal Google account on an address there) and
  Metabase makes an account, without admin rights, at a person's first Google sign-in.
- Someone leaves: deactivate them in Metabase (Admin settings, People) at once, which ends their
  Metabase sessions there and then, then take them off `METABASE_STAFF_EMAILS` and deploy (a gate
  session they already hold lasts up to 12 hours).

Only administrators manage people and connections; give others the "All Users" group only.

The load balancer asks every request to sign in with Google, so the provisioning command reaches
Metabase through a port forward to its task instead. That needs the AWS CLI with the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html):

```bash
TASK_ID=$(aws ecs list-tasks --cluster vet-production --service-name vet-production-metabase \
  --query 'taskArns[0]' --output text | sed 's#.*/##')
RUNTIME_ID=$(aws ecs describe-tasks --cluster vet-production --tasks "$TASK_ID" \
  --query 'tasks[0].containers[0].runtimeId' --output text)
aws ssm start-session --target "ecs:vet-production_${TASK_ID}_${RUNTIME_ID}" \
  --document-name AWS-StartPortForwardingSession \
  --parameters '{"portNumber":["3000"],"localPortNumber":["3030"]}'
```

Then, in a second terminal from the repository root:

```bash
export METABASE_URL=http://localhost:3030 METABASE_API_KEY='<the key>'
export METABASE_ADMIN_EMAIL='<your Google address>'
export REPORTS_DB_HOST=$(aws cloudformation describe-stacks --stack-name vet-production-data \
  --query "Stacks[0].Outputs[?OutputKey=='ReplicaEndpoint'].OutputValue" --output text)
export REPORTS_DB_PASSWORD=$(aws secretsmanager get-secret-value --secret-id vet/production/db-metabase \
  --query SecretString --output text)
export REPORTS_DB_SSL_ROOT_CERT=/app/certs/rds-combined-ca-bundle.pem
pnpm metabase:provision
```

Each run first keeps your account an active administrator (`lib/admin.js`): it creates the account
when Metabase has none with your address, reactivates it when someone deactivated it (Metabase then
drops its groups, so it is made an administrator again) and makes it an administrator when it is
not one. It prints what it changed and the names of the other administrators, and it never takes
anyone's rights away: demote someone in Admin settings, People. The connection reads the replica
over TLS with the certificate checked (`verify-full`, against the RDS certificate bundle inside
the image). Run the command again whenever a question file changes;
the `REPORTS_DB_*` lines are needed only the first time or to change the connection.

The files win: a question changed in Metabase goes back to its file on the next run, and a question
in the collection that no file names is listed, never deleted (archive it by hand if it is not
wanted). Staff can still make their own questions in their personal collections or elsewhere.

## Upgrades

`Dockerfile` pins the upstream image by tag and digest together; CI copies it into ECR as
`vet/metabase:<commit>` and the deploy runs that. Upgrade within a week of a Metabase security
release:

1. Read the release notes of every version in between.
2. Take a snapshot of the production database, which holds Metabase's settings:
   `aws rds create-db-snapshot --db-instance-identifier vet-production --db-snapshot-identifier vet-production-metabase-<version>`.
3. Change the tag and the digest (`docker buildx imagetools inspect metabase/metabase:<tag>` prints
   the digest of the index), try it locally (`pnpm metabase:up`, then the dashboard), merge and
   release.

A new version migrates its settings database before it serves, so the old task stops first and
Metabase is away for a few minutes. Metabase cannot go back to an older version on a migrated
database: the snapshot is the way back (restore it as a new instance and copy its `metabase`
database over). That holds for a failed deploy too: CloudFormation then rolls the service back
to the old version, which may not start on the settings the new one migrated; restore the
snapshot, or put the new version back and deploy again.

## Keys

- `vet/production/metabase-encryption-key` (`MB_ENCRYPTION_SECRET_KEY`) encrypts what Metabase
  stores about its connections. Never change the secret's value by itself: Metabase can no longer
  read the connection. To rotate it, run Metabase's `rotate-encryption-key` command with the old
  key in place, then store the new one.
- `vet/production/metabase-session-key` (`MB_SESSION_SECRET_KEY`) protects the sessions stored in
  the settings database; changing it signs everyone out of Metabase.
- `vet/production/db-metabase` is the role's password: the bootstrap task sets it, and Metabase
  reads it for its settings database. Provisioning copies it into the reports connection, so a new
  value means running the provisioning command again with `REPORTS_DB_*`.
