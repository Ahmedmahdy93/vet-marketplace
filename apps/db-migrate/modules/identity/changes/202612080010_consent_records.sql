--liquibase formatted sql logicalFilePath:identity/202612080010_consent_records.sql

--changeset claude:202612080010-1
--comment: Consent records (see "Privacy and consent" and "Data protection" in the architecture doc). The banner's choice is recorded for a visitor by the id the web app made for the device, and copied to the user at sign-up and sign-in; a user's current consent is the latest record for the purpose from any device. Append-only: the app inserts and reads, and the identity maintenance job deletes a subject's records three years after its last one (retention).
CREATE TABLE identity.consent_records (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  subject_kind text NOT NULL,
  subject_id text NOT NULL,
  purpose text NOT NULL,
  granted boolean NOT NULL,
  policy_version text NOT NULL,
  platform text NOT NULL DEFAULT 'web',
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT consent_records_subject_kind_check CHECK (subject_kind IN ('visitor', 'user')),
  CONSTRAINT consent_records_subject_id_check CHECK (subject_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  CONSTRAINT consent_records_purpose_check CHECK (purpose IN ('analytics')),
  CONSTRAINT consent_records_policy_version_check CHECK (length(policy_version) BETWEEN 1 AND 40),
  CONSTRAINT consent_records_platform_check CHECK (platform IN ('web', 'ios', 'android'))
);
CREATE INDEX consent_records_subject_idx ON identity.consent_records (subject_kind, subject_id, purpose, recorded_at DESC);
-- No UPDATE: a changed mind is a new record.
GRANT SELECT, INSERT, DELETE ON identity.consent_records TO identity_rw;
--rollback DROP TABLE identity.consent_records;
