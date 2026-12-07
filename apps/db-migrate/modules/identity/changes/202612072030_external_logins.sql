--liquibase formatted sql logicalFilePath:identity/202612072030_external_logins.sql

--changeset claude:202612072030-1
--comment: Google and Apple sign-in (see "API" in the architecture doc, "Supporting tables"): the provider's stable subject id for a user, one row per provider and user. The provider's email is kept only on the user. Erasure deletes the rows.
CREATE TABLE identity.external_logins (
  provider text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES identity.users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_signed_in_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT external_logins_pkey PRIMARY KEY (provider, subject),
  CONSTRAINT external_logins_user_provider_key UNIQUE (user_id, provider),
  CONSTRAINT external_logins_provider_check CHECK (provider IN ('google', 'apple')),
  CONSTRAINT external_logins_subject_check CHECK (length(subject) BETWEEN 1 AND 255)
);
GRANT SELECT, INSERT, UPDATE (last_signed_in_at), DELETE ON identity.external_logins TO identity_rw;
--rollback DROP TABLE identity.external_logins;
