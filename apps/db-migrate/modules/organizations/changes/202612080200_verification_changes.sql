--liquibase formatted sql logicalFilePath:organizations/202612080200_verification_changes.sql

--changeset claude:202612080200-1
--comment: The history of a buyer's verification (architecture doc, "Extensibility": a staff decision behind the buyer_verification switch). An owner asks once documents are attached (source buyer, to pending); staff approve or reject with a reason the buyer sees (source staff). Append-only; organizations.verification_status changes in the same transaction. changed_by points at identity.users without a foreign key.
CREATE TABLE organizations.verification_changes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES organizations.organizations (id),
  from_status text NOT NULL,
  to_status text NOT NULL,
  source text NOT NULL,
  changed_by uuid NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT verification_changes_from_status_check CHECK (from_status IN ('unverified', 'pending', 'verified', 'rejected')),
  CONSTRAINT verification_changes_to_status_check CHECK (to_status IN ('unverified', 'pending', 'verified', 'rejected')),
  CONSTRAINT verification_changes_distinct_check CHECK (from_status <> to_status),
  CONSTRAINT verification_changes_source_check CHECK (source IN ('buyer', 'staff')),
  CONSTRAINT verification_changes_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT verification_changes_rejection_reason_check CHECK (to_status <> 'rejected' OR reason IS NOT NULL)
);
CREATE INDEX verification_changes_organization_idx ON organizations.verification_changes (organization_id, created_at);
GRANT SELECT, INSERT ON organizations.verification_changes TO organizations_rw;
--rollback DROP TABLE organizations.verification_changes;
