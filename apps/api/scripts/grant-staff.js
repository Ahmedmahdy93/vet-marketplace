// @ts-check
/**
 * Local development only: gives an existing account a staff role, so you can open /admin.
 * Sign up in the web app first, then:
 *
 *   pnpm --filter @vet/api staff:grant you@example.com admin     (or ops, or a +20… phone number)
 *   pnpm --filter @vet/api staff:grant you@example.com none      (takes the role away)
 *
 * Connects as the master role (DB_MASTER_USER) from the repository's .env, because the `app`
 * role used by the API has no business writing staff roles outside a use case. The role reaches
 * the access token at the next sign-in or token refresh (within 15 minutes).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const envFile = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile); // the environment wins over the file
const env = process.env;

if (env.NODE_ENV === 'production' || (env.APP_ENV && env.APP_ENV !== 'development')) {
  console.error('staff:grant is for local development only.');
  process.exit(2);
}

const [identifier, role] = process.argv.slice(2);
if (!identifier || !role || !['admin', 'ops', 'none'].includes(role)) {
  console.error('Usage: pnpm --filter @vet/api staff:grant <email or +20… phone> <admin|ops|none>');
  process.exit(2);
}

const client = new pg.Client({
  host: env.DB_HOST ?? 'localhost',
  port: Number.parseInt(env.DB_PORT ?? '5432', 10),
  database: env.DB_NAME ?? 'vet',
  user: env.DB_MASTER_USER ?? 'vet',
  password: env.DB_MASTER_PASSWORD,
});
await client.connect();
try {
  const found = await client.query(
    `SELECT id FROM identity.users
      WHERE status <> 'erased' AND (lower(email) = lower($1) OR phone = $1)`,
    [identifier.trim()],
  );
  const user = found.rows[0];
  if (!user) {
    console.error(`No account with ${identifier}. Sign up in the web app first.`);
    process.exitCode = 1;
  } else if (role === 'none') {
    await client.query('DELETE FROM identity.staff_roles WHERE user_id = $1', [user.id]);
    console.log(`${identifier} is no longer staff. Sign out and in again to see it.`);
  } else {
    await client.query(
      `INSERT INTO identity.staff_roles (user_id, role) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, granted_at = now()`,
      [user.id, role],
    );
    console.log(`${identifier} is now ${role}. Sign out and in again, then open /ar/admin.`);
  }
} finally {
  await client.end();
}
