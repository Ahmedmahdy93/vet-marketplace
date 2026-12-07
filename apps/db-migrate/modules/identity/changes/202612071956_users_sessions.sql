--liquibase formatted sql logicalFilePath:identity/202612071956_users_sessions.sql

--changeset claude:202612071956-1
--comment: Users who sign in with an email or a phone number and a password (see "Core tables" and "API" in the architecture doc). Email is stored lowercased and phones in E.164. Erasure clears the personal columns and sets status erased; every other user stays reachable by email or phone. version grows with each change and numbers the user's events.
CREATE TABLE identity.users (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  email text,
  phone text,
  name text,
  password_hash text,
  preferred_language text NOT NULL DEFAULT 'ar',
  status text NOT NULL DEFAULT 'active',
  email_verified_at timestamptz,
  phone_verified_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_preferred_language_check CHECK (preferred_language IN ('ar', 'en')),
  CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended', 'erased')),
  CONSTRAINT users_email_check CHECK (email IS NULL OR (email = lower(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  CONSTRAINT users_phone_check CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{7,14}$'),
  CONSTRAINT users_contact_check CHECK (status = 'erased' OR num_nonnulls(email, phone) >= 1),
  CONSTRAINT users_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX users_email_key ON identity.users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX users_phone_key ON identity.users (phone) WHERE phone IS NOT NULL;
-- No DELETE: erasure is an UPDATE that keeps the row for the orders that point at it.
GRANT SELECT, INSERT, UPDATE ON identity.users TO identity_rw;
--rollback DROP TABLE identity.users;

--changeset claude:202612071956-2
--comment: One session per device sign-in, with rotating refresh tokens (see "API" in the architecture doc). Only token hashes are stored. A refresh token presented a second time means it was stolen, so the whole session is revoked.
CREATE TABLE identity.sessions (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES identity.users (id),
  platform text NOT NULL DEFAULT 'web',
  app_version text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_reason text,
  CONSTRAINT sessions_platform_check CHECK (platform IN ('web', 'ios', 'android')),
  CONSTRAINT sessions_revoked_reason_check CHECK (revoked_reason IS NULL OR revoked_reason IN ('sign_out', 'token_reuse', 'password_change', 'erasure', 'staff')),
  CONSTRAINT sessions_revoked_check CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
);
CREATE INDEX sessions_user_id_idx ON identity.sessions (user_id) WHERE revoked_at IS NULL;
CREATE TABLE identity.refresh_tokens (
  token_hash text PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES identity.sessions (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CONSTRAINT refresh_tokens_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX refresh_tokens_session_id_idx ON identity.refresh_tokens (session_id);
-- Erasure deletes sessions; the cascade removes their tokens. A token is otherwise only marked used.
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.sessions TO identity_rw;
GRANT SELECT, INSERT, UPDATE (used_at) ON identity.refresh_tokens TO identity_rw;
--rollback DROP TABLE identity.refresh_tokens;
--rollback DROP TABLE identity.sessions;

--changeset claude:202612071956-3
--comment: Staff roles, ops or admin, one per user (see "API", permissions). The access token carries the role for its 15 minutes, so a change takes effect at the next refresh.
CREATE TABLE identity.staff_roles (
  user_id uuid PRIMARY KEY REFERENCES identity.users (id),
  role text NOT NULL,
  granted_by uuid REFERENCES identity.users (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_roles_role_check CHECK (role IN ('ops', 'admin'))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.staff_roles TO identity_rw;
--rollback DROP TABLE identity.staff_roles;

--changeset claude:202612071956-4
--comment: Sign-in lockouts count failed attempts per identifier, known or unknown, keyed by a hash so no address is kept (see "API", rate limits and lockouts). Rows are written in their own transaction so a failed sign-in keeps its count, and a scheduled job may delete stale rows.
CREATE TABLE identity.sign_in_lockouts (
  identifier_hash text PRIMARY KEY,
  failed_attempts integer NOT NULL DEFAULT 1,
  first_failed_at timestamptz NOT NULL DEFAULT now(),
  last_failed_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  CONSTRAINT sign_in_lockouts_identifier_hash_check CHECK (identifier_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT sign_in_lockouts_failed_attempts_check CHECK (failed_attempts >= 1)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.sign_in_lockouts TO identity_rw;
--rollback DROP TABLE identity.sign_in_lockouts;
