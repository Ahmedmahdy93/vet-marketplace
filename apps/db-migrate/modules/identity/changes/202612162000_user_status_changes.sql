--liquibase formatted sql logicalFilePath:identity/202612162000_user_status_changes.sql

--changeset claude:202612162000-1
--comment: Staff suspending and reinstating an account (spec, "Admin and operations": block accounts). Append-only: identity.users.status moves in the same transaction, the user's sessions are revoked with reason staff, and sign-in, refresh, SMS codes and password reset answer identity.account_suspended. A suspension needs a reason, read by staff only. changed_by is the staff member.
CREATE TABLE identity.user_status_changes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES identity.users (id),
  from_status text NOT NULL,
  to_status text NOT NULL,
  reason text,
  changed_by uuid NOT NULL REFERENCES identity.users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_status_changes_from_status_check CHECK (from_status IN ('active', 'suspended')),
  CONSTRAINT user_status_changes_to_status_check CHECK (to_status IN ('active', 'suspended')),
  CONSTRAINT user_status_changes_distinct_check CHECK (from_status <> to_status),
  CONSTRAINT user_status_changes_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT user_status_changes_suspension_reason_check CHECK (to_status <> 'suspended' OR reason IS NOT NULL)
);
CREATE INDEX user_status_changes_user_idx ON identity.user_status_changes (user_id, created_at);
GRANT SELECT, INSERT ON identity.user_status_changes TO identity_rw;
--rollback DROP TABLE identity.user_status_changes;
