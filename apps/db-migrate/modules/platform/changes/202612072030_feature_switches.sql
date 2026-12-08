--liquibase formatted sql logicalFilePath:platform/202612072030_feature_switches.sql

--changeset claude:202612072030-1
--comment: Feature switches (see "Extensibility" in the architecture doc): one row per switch, keyed by name, which staff turn on or off in the admin panel without a release. Day-one switches are reference data, inserted below and never overwritten by a later changeset. id numbers the switch's events; version grows with every change.
CREATE TABLE platform.feature_switches (
  key text PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT uuidv7(),
  enabled boolean NOT NULL,
  description text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT feature_switches_key_check CHECK (key ~ '^[a-z][a-z0-9_]{1,62}$'),
  CONSTRAINT feature_switches_version_check CHECK (version >= 1)
);
-- Switches are reference data: the app flips them but never adds or removes one.
GRANT SELECT, UPDATE (enabled, version, updated_at, updated_by) ON platform.feature_switches TO platform_rw;
--rollback DROP TABLE platform.feature_switches;

--changeset claude:202612072030-2
--comment: The day-one switches: buyer verification, SMS OTP, quotes, social login. Only inserted; admin edits are kept.
INSERT INTO platform.feature_switches (key, enabled, description) VALUES
  ('buyer_verification', false, 'Buyers must be verified by staff before they can order.'),
  ('sms_otp', false, 'Sign-in and phone verification with a code sent by SMS.'),
  ('quotes', true, 'Buyers can request quotes and sellers can answer them.'),
  ('social_login', true, 'Sign-in with Google and Apple.')
ON CONFLICT (key) DO NOTHING;
--rollback DELETE FROM platform.feature_switches WHERE key IN ('buyer_verification', 'sms_otp', 'quotes', 'social_login');
