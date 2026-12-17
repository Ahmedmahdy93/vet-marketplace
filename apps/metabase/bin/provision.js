#!/usr/bin/env node
// @ts-check
/**
 * Puts the owner metrics on a Metabase (lib/provision.js): `pnpm metabase:provision`.
 *
 *   METABASE_URL              Metabase's address (default http://localhost:3030)
 *   METABASE_API_KEY          an API key of the Administrators group, or
 *   METABASE_USER and METABASE_PASSWORD, an administrator's sign-in (local runs)
 *   METABASE_DATABASE_NAME    the reports database's name in Metabase (default Marketplace)
 *   METABASE_ADMIN_EMAIL      the owner's Google address: provisioning first keeps that account an
 *                             active administrator (lib/admin.js); the deploy's staff gate admits
 *                             the same address
 *
 * With REPORTS_DB_HOST set, provisioning also adds or updates that database connection, as
 * Metabase reaches it: REPORTS_DB_PORT (5432), REPORTS_DB_NAME (vet), REPORTS_DB_USER (metabase),
 * REPORTS_DB_PASSWORD (else DB_METABASE_PASSWORD) and REPORTS_DB_SSL_ROOT_CERT, the CA bundle's
 * path inside the Metabase container (/app/certs/rds-combined-ca-bundle.pem in the image; required for an
 * RDS host, and it turns on verify-full).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureAdmin, isEmailAddress } from '../lib/admin.js';
import { MetabaseApi } from '../lib/metabase-api.js';
import { provision } from '../lib/provision.js';
import { parseQuestions } from '../lib/questions.js';

const QUESTIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'questions');
const env = process.env;

/** @param {string} name @returns {string | undefined} */
function value(name) {
  const text = env[name]?.trim();
  return text ? text : undefined;
}

/** @returns {import('../lib/provision.js').Connection | null} */
function connection() {
  const host = value('REPORTS_DB_HOST');
  if (host === undefined) return null;
  const password = value('REPORTS_DB_PASSWORD') ?? value('DB_METABASE_PASSWORD');
  if (password === undefined) {
    throw new Error('Set REPORTS_DB_PASSWORD (or DB_METABASE_PASSWORD) with REPORTS_DB_HOST.');
  }
  const sslRootCertPath = value('REPORTS_DB_SSL_ROOT_CERT') ?? null;
  if (sslRootCertPath === null && host.endsWith('.rds.amazonaws.com')) {
    throw new Error(
      'An RDS host needs REPORTS_DB_SSL_ROOT_CERT (/app/certs/rds-combined-ca-bundle.pem).',
    );
  }
  const port = Number(value('REPORTS_DB_PORT') ?? '5432');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('REPORTS_DB_PORT is not a port number.');
  }
  return {
    host,
    port,
    dbname: value('REPORTS_DB_NAME') ?? 'vet',
    user: value('REPORTS_DB_USER') ?? 'metabase',
    password,
    sslRootCertPath,
  };
}

async function api() {
  const url = value('METABASE_URL') ?? 'http://localhost:3030';
  const apiKey = value('METABASE_API_KEY');
  if (apiKey !== undefined) return MetabaseApi.withApiKey(url, apiKey);
  const user = value('METABASE_USER');
  const password = value('METABASE_PASSWORD');
  if (user === undefined || password === undefined) {
    throw new Error('Set METABASE_API_KEY, or METABASE_USER and METABASE_PASSWORD.');
  }
  return MetabaseApi.signIn(url, user, password);
}

/** @returns {string | undefined} */
function adminEmail() {
  const email = value('METABASE_ADMIN_EMAIL');
  // The message never repeats the value: it may be someone's address.
  if (email !== undefined && !isEmailAddress(email)) {
    throw new Error('METABASE_ADMIN_EMAIL is not one email address.');
  }
  return email;
}

try {
  const owner = adminEmail();
  const metabase = await api();
  if (owner === undefined) {
    console.log(
      'Admin account: not checked (set METABASE_ADMIN_EMAIL to keep yours an administrator)',
    );
  } else {
    const admin = await ensureAdmin(metabase, owner);
    console.log(`Admin account ${String(admin.id)}: ${admin.change}`);
    console.log(
      `Other administrators: ${admin.otherAdmins.length === 0 ? 'none' : admin.otherAdmins.join(', ')}`,
    );
  }
  const questions = parseQuestions(
    readdirSync(QUESTIONS)
      .filter((file) => file.endsWith('.sql'))
      .map((file) => ({ file, text: readFileSync(path.join(QUESTIONS, file), 'utf8') })),
  );
  const outcome = await provision(metabase, {
    databaseName: value('METABASE_DATABASE_NAME') ?? 'Marketplace',
    connection: connection(),
    collectionName: 'Owner metrics',
    dashboardName: 'Owner metrics',
    questions,
  });
  console.log(`Database ${String(outcome.databaseId)}: ${outcome.database}`);
  for (const [change, names] of Object.entries(outcome.questions)) {
    console.log(`Questions ${change}: ${String(names.length)}`);
  }
  console.log(`Dashboard ${String(outcome.dashboardId)}: ${outcome.dashboard}`);
  if (outcome.notInFiles.length > 0) {
    console.log(`In the collection but in no file (archive them by hand if unwanted):`);
    for (const name of outcome.notInFiles) console.log(`  ${name}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
