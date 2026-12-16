--liquibase formatted sql logicalFilePath:organizations/202612162000_organization_blocks.sql

--changeset claude:202612162000-1
--comment: Staff block a buyer organization (spec, "Admin and operations": block accounts). A blocked organization cannot check out, ask for quotes or accept one; its members still sign in, read their orders, pay for them and open claims. blocked_reason is the latest block's reason, shown to the members; status moves only with a row of status_changes, and version grows with it.
ALTER TABLE organizations.organizations
  ADD COLUMN status text NOT NULL DEFAULT 'active',
  ADD COLUMN blocked_reason text,
  ADD CONSTRAINT organizations_status_check CHECK (status IN ('active', 'blocked')),
  ADD CONSTRAINT organizations_blocked_reason_check CHECK ((status = 'blocked') = (blocked_reason IS NOT NULL) AND (blocked_reason IS NULL OR length(blocked_reason) BETWEEN 1 AND 500));
--rollback ALTER TABLE organizations.organizations DROP CONSTRAINT organizations_blocked_reason_check, DROP CONSTRAINT organizations_status_check, DROP COLUMN blocked_reason, DROP COLUMN status;

--changeset claude:202612162000-2
--comment: The history of blocks: who blocked or unblocked an organization, when and why. Append-only; organizations.status changes in the same transaction. A block needs a reason (the members read it); an unblock may give one for staff. changed_by is the staff member, without a foreign key to identity.users as modules own their tables.
CREATE TABLE organizations.status_changes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES organizations.organizations (id),
  from_status text NOT NULL,
  to_status text NOT NULL,
  reason text,
  changed_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT status_changes_from_status_check CHECK (from_status IN ('active', 'blocked')),
  CONSTRAINT status_changes_to_status_check CHECK (to_status IN ('active', 'blocked')),
  CONSTRAINT status_changes_distinct_check CHECK (from_status <> to_status),
  CONSTRAINT status_changes_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT status_changes_block_reason_check CHECK (to_status <> 'blocked' OR reason IS NOT NULL)
);
CREATE INDEX status_changes_organization_idx ON organizations.status_changes (organization_id, created_at);
GRANT SELECT, INSERT ON organizations.status_changes TO organizations_rw;
--rollback DROP TABLE organizations.status_changes;
