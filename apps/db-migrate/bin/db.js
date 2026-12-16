#!/usr/bin/env node
// @ts-check
/**
 * Runs Liquibase for the bootstrap changelog and every module changelog, in a fixed order.
 *
 *   node bin/db.js migrate                 bootstrap (as master) then update every module (as migrator)
 *   node bin/db.js migrate-modules         update every module only (the deploy's db-migrate task)
 *   node bin/db.js status                  pending changesets per module
 *   node bin/db.js update-sql              the SQL that migrate would run, for review
 *   node bin/db.js tag <name>              tag every module's current state
 *   node bin/db.js rollback <module> <n>   roll back the last n changesets of one module
 *   node bin/db.js rollback-to-tag <name>  roll every module back to a tag
 *   node bin/db.js drop                    drop every module schema's objects, tracking tables included
 *   node bin/db.js reset                   drop, then migrate again
 *   node bin/db.js new <module> <slug>     create a changeset file and list it in the changelog
 *   node bin/db.js release-locks           clear a lock left by a killed runner
 *
 * Connection comes from the environment (see ../README.md): DB_HOST, DB_PORT, DB_NAME,
 * DB_MASTER_USER, DB_MASTER_PASSWORD (bootstrap only), DB_MIGRATOR_PASSWORD, DB_APP_PASSWORD and,
 * where Metabase runs, DB_METABASE_PASSWORD.
 * DB_SSL_MODE (such as verify-full) and DB_SSL_ROOT_CERT (a CA bundle) turn TLS on, as on AWS.
 * Liquibase is found through LIQUIBASE_HOME or on PATH; with DB_RUNNER=docker it runs in the
 * compose image instead (docker compose --profile tools run liquibase). DB_DRY_RUN=1 prints the
 * commands without running them.
 */
import { spawnSync } from 'node:child_process';
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = readFileSync(path.join(ROOT, 'modules', 'ORDER'), 'utf8')
  .trim()
  .split('\n');

const env = process.env;
const host = env.DB_HOST ?? 'localhost';
const port = env.DB_PORT ?? '5432';
const name = env.DB_NAME ?? 'vet';
/** JDBC URL parameters for TLS: none locally, verify-full against the RDS bundle on AWS. */
const urlParameters = env.DB_SSL_MODE
  ? `?sslmode=${env.DB_SSL_MODE}${env.DB_SSL_ROOT_CERT ? `&sslrootcert=${env.DB_SSL_ROOT_CERT}` : ''}`
  : '';

/** @param {string} key */
function required(key) {
  const value = env[key];
  if (value === undefined || value === '') {
    console.error(`Missing ${key} in the environment (see apps/db-migrate/README.md)`);
    process.exit(2);
  }
  return value;
}

/** @returns {{ binary: string, prefix: string[], host: string, port: string, cwd: string }} */
function runner() {
  if (env.DB_RUNNER === 'docker') {
    // Inside the compose network the database is the `postgres` service on its own port 5432,
    // whatever DB_PORT it is published on; changelogs are mounted into the container.
    return {
      binary: 'docker',
      prefix: [
        'compose',
        '--profile',
        'tools',
        'run',
        '--rm',
        '-T',
        '-e',
        'LIQUIBASE_COMMAND_PASSWORD',
        'liquibase',
      ],
      host: 'postgres',
      port: '5432',
      cwd: path.resolve(ROOT, '..', '..'),
    };
  }
  return {
    binary: env.LIQUIBASE_HOME ? path.join(env.LIQUIBASE_HOME, 'liquibase') : 'liquibase',
    prefix: [],
    host,
    port,
    cwd: ROOT,
  };
}

/**
 * @param {{ changelog: string, trackingSchema: string, user: string, password: string }} target
 * @param {string[]} args
 */
function liquibase(target, args) {
  const run = runner();
  const argv = [
    ...run.prefix,
    '--show-banner=false',
    `--log-level=${env.LIQUIBASE_LOG_LEVEL ?? 'warning'}`,
    `--url=jdbc:postgresql://${run.host}:${run.port}/${name}${urlParameters}`,
    `--username=${target.user}`,
    `--changelog-file=${target.changelog}`,
    `--liquibase-schema-name=${target.trackingSchema}`,
    ...args,
  ];
  if (env.DB_DRY_RUN) {
    console.log(`${run.binary} ${argv.join(' ')}`);
    return;
  }
  const result = spawnSync(run.binary, argv, {
    cwd: run.cwd,
    stdio: 'inherit',
    // The password goes through the environment, never the command line.
    env: { ...env, LIQUIBASE_COMMAND_PASSWORD: target.password },
  });
  if (result.error) {
    console.error(`Could not start Liquibase: ${result.error.message}`);
    process.exit(2);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function bootstrapTarget() {
  return {
    changelog: 'bootstrap/changelog.yaml',
    trackingSchema: 'public',
    user: required('DB_MASTER_USER'),
    password: required('DB_MASTER_PASSWORD'),
  };
}

/** @param {string} module */
function moduleTarget(module) {
  if (!MODULES.includes(module)) {
    console.error(`Unknown module "${module}". Modules: ${MODULES.join(', ')}`);
    process.exit(2);
  }
  return {
    changelog: `modules/${module}/changelog.yaml`,
    trackingSchema: module,
    user: 'migrator',
    password: required('DB_MIGRATOR_PASSWORD'),
  };
}

/**
 * A SCRAM-SHA-256 verifier (RFC 7677), the form PostgreSQL keeps in pg_authid. Sending this
 * instead of the password keeps the plain text out of Liquibase's output and server logs.
 * @param {string} password
 */
export function scramVerifier(password, salt = randomBytes(16), iterations = 4096) {
  const saltedPassword = pbkdf2Sync(password.normalize('NFKC'), salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', saltedPassword).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', saltedPassword).update('Server Key').digest();
  const b64 = (/** @type {Buffer} */ buffer) => buffer.toString('base64');
  return `SCRAM-SHA-256$${String(iterations)}:${b64(salt)}$${b64(storedKey)}:${b64(serverKey)}`;
}

/**
 * Sets role passwords from the environment, as the master. Never part of a changeset. Metabase's
 * is optional: without DB_METABASE_PASSWORD the role keeps no password and cannot sign in, as in
 * an environment without Metabase.
 */
function setPasswords() {
  /** @type {[string, string][]} */
  const passwords = [
    ['migrator', required('DB_MIGRATOR_PASSWORD')],
    ['app', required('DB_APP_PASSWORD')],
  ];
  const metabase = env.DB_METABASE_PASSWORD;
  if (metabase !== undefined && metabase !== '') passwords.push(['metabase', metabase]);
  const statements = passwords.map(
    ([role, password]) => `ALTER ROLE ${role} PASSWORD '${scramVerifier(password)}';`,
  );
  // Written inside this app so the compose runner sees it through its mount; removed right after.
  const dir = mkdtempSync(path.join(ROOT, 'bootstrap', '.passwords-'));
  const file = path.join(dir, 'passwords.sql');
  try {
    writeFileSync(file, statements.join('\n') + '\n', { mode: 0o600 });
    liquibase(bootstrapTarget(), ['execute-sql', `--sql-file=${path.relative(ROOT, file)}`]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function bootstrap() {
  console.log('== bootstrap (as master)');
  liquibase(bootstrapTarget(), ['update']);
  setPasswords();
}

/** @param {string[]} args */
function eachModule(args) {
  for (const module of MODULES) {
    console.log(`== ${module}`);
    liquibase(moduleTarget(module), args);
  }
}

/**
 * Liquibase's drop-all leaves types behind, so a module's DOMAINs (such as orders.order_status)
 * would make the next migration fail with "type already exists": drop them too.
 * @param {string} module
 */
function dropDomains(module) {
  if (!/^[a-z_]+$/.test(module)) {
    console.error(`Unexpected module name "${module}"`);
    process.exit(2);
  }
  const sql = [
    'DO $$',
    'DECLARE d record;',
    'BEGIN',
    '  FOR d IN',
    '    SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace',
    `    WHERE n.nspname = '${module}' AND t.typtype = 'd'`,
    '  LOOP',
    `    EXECUTE format('DROP DOMAIN %I.%I CASCADE', '${module}', d.typname);`,
    '  END LOOP;',
    'END $$',
  ].join('\n');
  // The block holds semicolons, so the statement delimiter must be one the block never uses.
  liquibase(moduleTarget(module), ['execute-sql', `--sql=${sql}`, '--delimiter=@@']);
}

/**
 * Drops every object in every module schema (the schemas themselves stay), last module first:
 * Liquibase's drop-all for tables, views, sequences and functions, then the schema's domains.
 */
function dropModules() {
  for (const module of [...MODULES].reverse()) {
    console.log(`== drop ${module}`);
    liquibase(moduleTarget(module), ['drop-all', '--force', `--schemas=${module}`]);
    dropDomains(module);
  }
}

/**
 * @param {string} module
 * @param {string} slug
 */
function newChangeset(module, slug) {
  moduleTarget(module);
  if (!/^[a-z][a-z0-9_]*$/.test(slug)) {
    console.error('The slug must be snake_case: letters, digits and underscores.');
    process.exit(2);
  }
  const stamp = new Date().toISOString().replaceAll(/[-:T]/g, '').slice(0, 12);
  const file = `${stamp}_${slug}.sql`;
  const changes = path.join(ROOT, 'modules', module, 'changes', file);
  if (existsSync(changes)) {
    console.error(`${changes} already exists; wait a minute and try again.`);
    process.exit(2);
  }
  writeFileSync(
    changes,
    `--liquibase formatted sql logicalFilePath:${module}/${file}

--changeset ${env.USER ?? 'dev'}:${stamp}-1
--comment: What this changes and why.
-- Touch only the ${module} schema. New tables need GRANTs to ${module}_rw.
--rollback -- the statements that undo it, one per --rollback line
`,
  );
  const changelog = path.join(ROOT, 'modules', module, 'changelog.yaml');
  const entry = `  - include:\n      file: changes/${file}\n      relativeToChangelogFile: true\n`;
  writeFileSync(changelog, readFileSync(changelog, 'utf8') + entry);
  console.log(`Created modules/${module}/changes/${file} and listed it in changelog.yaml`);
}

const [command, a, b] = process.argv.slice(2);
const isMain =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain)
  switch (command) {
    case 'migrate':
      bootstrap();
      eachModule(['update']);
      break;
    case 'bootstrap':
      bootstrap();
      break;
    case 'migrate-modules':
      eachModule(['update']);
      break;
    case 'status':
      eachModule(['status', '--verbose']);
      break;
    case 'update-sql':
      eachModule(['update-sql']);
      break;
    case 'tag':
      if (!a) {
        console.error('Usage: tag <name>');
        process.exit(2);
      }
      eachModule(['tag', `--tag=${a}`]);
      break;
    case 'rollback':
      if (!a || !b) {
        console.error('Usage: rollback <module> <count>');
        process.exit(2);
      }
      liquibase(moduleTarget(a), ['rollback-count', `--count=${b}`]);
      break;
    case 'rollback-to-tag':
      if (!a) {
        console.error('Usage: rollback-to-tag <name>');
        process.exit(2);
      }
      for (const module of [...MODULES].reverse()) {
        console.log(`== ${module}`);
        liquibase(moduleTarget(module), ['rollback', `--tag=${a}`]);
      }
      break;
    case 'drop':
      dropModules();
      break;
    case 'reset':
      dropModules();
      eachModule(['update']);
      break;
    case 'new':
      if (!a || !b) {
        console.error('Usage: new <module> <slug>');
        process.exit(2);
      }
      newChangeset(a, b);
      break;
    case 'release-locks':
      eachModule(['release-locks']);
      break;
    default:
      console.error(
        'Usage: db.js <migrate|bootstrap|status|update-sql|tag|rollback|rollback-to-tag|drop|reset|new|release-locks>',
      );
      process.exit(2);
  }
