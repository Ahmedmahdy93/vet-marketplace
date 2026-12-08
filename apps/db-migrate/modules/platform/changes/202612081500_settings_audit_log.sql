--liquibase formatted sql logicalFilePath:platform/202612081500_settings_audit_log.sql

--changeset claude:202612081500-1
--comment: Typed platform settings (see "Core tables" in the architecture doc): one row with a column per setting, so a new setting is a migration and the code reads typed values. version is the optimistic lock: the admin panel sends the version it read, and a stale save answers 409.
CREATE TABLE platform.settings (
  id smallint PRIMARY KEY,
  default_commission_percent shared.percent NOT NULL,
  promo_months integer NOT NULL,
  claim_window_days integer NOT NULL,
  settlement_grace_days integer NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT settings_single_row_check CHECK (id = 1),
  CONSTRAINT settings_periods_check CHECK (promo_months >= 0 AND claim_window_days > 0 AND settlement_grace_days >= 0),
  CONSTRAINT settings_version_check CHECK (version >= 1)
);
-- The row is reference data: the app changes values but never adds or removes the row.
GRANT SELECT, UPDATE (default_commission_percent, promo_months, claim_window_days, settlement_grace_days, version, updated_at, updated_by) ON platform.settings TO platform_rw;
--rollback DROP TABLE platform.settings;

--changeset claude:202612081500-2
--comment: The launch values (spec: default commission 5%, new sellers free for 3 months, a 7-day claim window; the settlement grace period is a first guess). Only inserted; admin edits are kept.
INSERT INTO platform.settings (id, default_commission_percent, promo_months, claim_window_days, settlement_grace_days)
VALUES (1, 5.00, 3, 7, 7)
ON CONFLICT (id) DO NOTHING;
--rollback DELETE FROM platform.settings WHERE id = 1;

--changeset claude:202612081500-3
--comment: The audit log (see "Core tables" and "Data protection" in the architecture doc): one row per <module>.AuditRecorded event, written by Platform's consumer in the worker. id is the event id, so a redelivery changes nothing. before and after hold the changed fields only and never personal values; the publishing module masks them. Append-only for the app.
CREATE TABLE platform.audit_entries (
  id uuid PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  changed_fields text[] NOT NULL,
  before jsonb,
  after jsonb,
  request_id text,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT audit_entries_action_check CHECK (action ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'),
  CONSTRAINT audit_entries_entity_type_check CHECK (entity_type ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$')
);
-- Lists order by id: a UUIDv7, so newest first is a walk down the primary key, and a page's cursor is an id.
CREATE INDEX audit_entries_entity_idx ON platform.audit_entries (entity_type, entity_id, id DESC);
CREATE INDEX audit_entries_actor_idx ON platform.audit_entries (actor_id, id DESC) WHERE actor_id IS NOT NULL;
GRANT SELECT, INSERT ON platform.audit_entries TO platform_rw;
--rollback DROP TABLE platform.audit_entries;
