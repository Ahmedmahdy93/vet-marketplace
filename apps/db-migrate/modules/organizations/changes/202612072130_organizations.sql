--liquibase formatted sql logicalFilePath:organizations/202612072130_organizations.sql

--changeset claude:202612072130-1
--comment: Buyer organizations (see "Core tables" in the architecture doc): a clinic, pet shop, farm or consumer. Every buyer orders as an organization, so checkout has one model; a consumer has no tax number. version is the optimistic lock (409 common.version_conflict on a stale write) and numbers the events. Verification is a staff decision behind the buyer_verification switch.
CREATE TABLE organizations.organizations (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  name text NOT NULL,
  buyer_type text NOT NULL,
  tax_number text,
  verification_status text NOT NULL DEFAULT 'unverified',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organizations_name_check CHECK (length(name) BETWEEN 1 AND 160),
  CONSTRAINT organizations_buyer_type_check CHECK (buyer_type IN ('clinic', 'pet_shop', 'farm', 'consumer')),
  CONSTRAINT organizations_tax_number_check CHECK (tax_number IS NULL OR tax_number ~ '^[0-9]{9}$'),
  CONSTRAINT organizations_consumer_tax_check CHECK (buyer_type <> 'consumer' OR tax_number IS NULL),
  CONSTRAINT organizations_verification_status_check CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
  CONSTRAINT organizations_version_check CHECK (version >= 1)
);
GRANT SELECT, INSERT, UPDATE ON organizations.organizations TO organizations_rw;
--rollback DROP TABLE organizations.organizations;

--changeset claude:202612072130-2
--comment: Who may act for an organization. user_id points at identity.users without a foreign key, as modules own their tables; the creator is the owner. Rows outside the caller's memberships answer 404 (see "API", permissions).
CREATE TABLE organizations.members (
  organization_id uuid NOT NULL REFERENCES organizations.organizations (id),
  user_id uuid NOT NULL,
  role text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT members_pkey PRIMARY KEY (organization_id, user_id),
  CONSTRAINT members_role_check CHECK (role IN ('owner', 'member'))
);
CREATE INDEX members_user_id_idx ON organizations.members (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations.members TO organizations_rw;
--rollback DROP TABLE organizations.members;

--changeset claude:202612072130-3
--comment: Delivery addresses. region_code is a governorate from platform.regions, checked through Platform's interface rather than a foreign key across schemas; orders copy the address at checkout. One default per organization.
CREATE TABLE organizations.addresses (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES organizations.organizations (id),
  label text,
  region_code text NOT NULL,
  city text NOT NULL,
  address_line text NOT NULL,
  contact_name text NOT NULL,
  phone text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT addresses_label_check CHECK (label IS NULL OR length(label) BETWEEN 1 AND 60),
  CONSTRAINT addresses_region_code_check CHECK (region_code ~ '^EG-[A-Z]{1,3}$'),
  CONSTRAINT addresses_city_check CHECK (length(city) BETWEEN 1 AND 80),
  CONSTRAINT addresses_address_line_check CHECK (length(address_line) BETWEEN 1 AND 240),
  CONSTRAINT addresses_contact_name_check CHECK (length(contact_name) BETWEEN 1 AND 120),
  CONSTRAINT addresses_phone_check CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')
);
CREATE INDEX addresses_organization_id_idx ON organizations.addresses (organization_id);
CREATE UNIQUE INDEX addresses_default_key ON organizations.addresses (organization_id) WHERE is_default;
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations.addresses TO organizations_rw;
--rollback DROP TABLE organizations.addresses;
