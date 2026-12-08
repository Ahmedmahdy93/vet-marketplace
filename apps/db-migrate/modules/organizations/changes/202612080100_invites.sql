--liquibase formatted sql logicalFilePath:organizations/202612080100_invites.sql

--changeset claude:202612080100-1
--comment: Invitations to join an organization. An owner gets a one-time code to pass on (WhatsApp, in person); whoever signs in and sends it becomes a member with the invite's role. Only the SHA-256 of the code is stored, so a database read gives no way in. An invite is open until it is accepted, revoked or expires. No contact data is kept, so there is nothing to erase.
CREATE TABLE organizations.invites (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES organizations.organizations (id),
  role text NOT NULL,
  code_hash text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_by uuid,
  accepted_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT invites_role_check CHECK (role IN ('owner', 'member')),
  CONSTRAINT invites_code_hash_key UNIQUE (code_hash),
  CONSTRAINT invites_code_hash_check CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT invites_expires_check CHECK (expires_at > created_at),
  CONSTRAINT invites_accepted_check CHECK ((accepted_by IS NULL) = (accepted_at IS NULL)),
  CONSTRAINT invites_outcome_check CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);
CREATE INDEX invites_open_idx ON organizations.invites (organization_id) WHERE accepted_at IS NULL AND revoked_at IS NULL;
-- The app records an outcome; it never rewrites the code hash or the role.
GRANT SELECT, INSERT, UPDATE (accepted_by, accepted_at, revoked_at) ON organizations.invites TO organizations_rw;
--rollback DROP TABLE organizations.invites;
