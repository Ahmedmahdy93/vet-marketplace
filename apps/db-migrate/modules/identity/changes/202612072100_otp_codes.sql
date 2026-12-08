--liquibase formatted sql logicalFilePath:identity/202612072100_otp_codes.sql

--changeset claude:202612072100-1
--comment: One-time codes sent by SMS for sign-in by phone (see "API" in the architecture doc), behind the sms_otp switch. The phone is kept as a hash and the code as a salted hash, so the table holds neither. A code expires after 10 minutes, dies after 5 wrong tries and is used once; the identity maintenance job deletes rows a day after they expire.
CREATE TABLE identity.otp_codes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  identifier_hash text NOT NULL,
  purpose text NOT NULL DEFAULT 'sign_in',
  code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  wrong_attempts integer NOT NULL DEFAULT 0,
  used_at timestamptz,
  CONSTRAINT otp_codes_identifier_hash_check CHECK (identifier_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT otp_codes_code_hash_check CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT otp_codes_purpose_check CHECK (purpose IN ('sign_in')),
  CONSTRAINT otp_codes_wrong_attempts_check CHECK (wrong_attempts >= 0)
);
CREATE INDEX otp_codes_identifier_hash_idx ON identity.otp_codes (identifier_hash, created_at DESC);
GRANT SELECT, INSERT, UPDATE (wrong_attempts, used_at), DELETE ON identity.otp_codes TO identity_rw;
--rollback DROP TABLE identity.otp_codes;
