--liquibase formatted sql logicalFilePath:sellers/202612131300_sellers.sql

--changeset claude:202612131300-1
--comment: Sellers (see "Core tables" in the architecture doc): the businesses that sell on the marketplace, and the platform's own store (is_platform, at most one) that sells own stock. A seller applies and waits as pending; staff approve, suspend, reinstate and close it through commands that write status_changes in the same transaction. version is the optimistic lock (409 common.version_conflict on a stale write) and numbers the events. score is the staff-set rating that ranks a seller's offers after stock and price. about is text the seller writes, kept with the language of its script (see Multilingual data). vat_registered_from is NULL while the seller is not VAT-registered.
CREATE TABLE sellers.sellers (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  name text NOT NULL,
  legal_name text NOT NULL,
  commercial_register_number text NOT NULL,
  tax_number text NOT NULL,
  vat_registered_from date,
  region_code text NOT NULL,
  city text NOT NULL,
  address_line text NOT NULL,
  about text,
  about_language_code text,
  min_order_value shared.money_amount NOT NULL DEFAULT 0,
  score smallint NOT NULL DEFAULT 50,
  status text NOT NULL DEFAULT 'pending',
  is_platform boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sellers_name_check CHECK (length(name) BETWEEN 1 AND 120),
  CONSTRAINT sellers_legal_name_check CHECK (length(legal_name) BETWEEN 1 AND 160),
  CONSTRAINT sellers_commercial_register_number_check CHECK (length(commercial_register_number) BETWEEN 1 AND 60),
  CONSTRAINT sellers_tax_number_check CHECK (tax_number ~ '^[0-9]{9}$'),
  CONSTRAINT sellers_region_code_check CHECK (region_code ~ '^EG-[A-Z]{1,3}$'),
  CONSTRAINT sellers_city_check CHECK (length(city) BETWEEN 1 AND 80),
  CONSTRAINT sellers_address_line_check CHECK (length(address_line) BETWEEN 1 AND 240),
  CONSTRAINT sellers_about_check CHECK (about IS NULL OR length(about) BETWEEN 1 AND 2000),
  CONSTRAINT sellers_about_language_check CHECK ((about IS NULL) = (about_language_code IS NULL)),
  CONSTRAINT sellers_about_language_code_check CHECK (about_language_code IS NULL OR about_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT sellers_min_order_value_check CHECK (min_order_value >= 0),
  CONSTRAINT sellers_score_check CHECK (score BETWEEN 0 AND 100),
  CONSTRAINT sellers_status_check CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
  CONSTRAINT sellers_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX sellers_platform_key ON sellers.sellers (is_platform) WHERE is_platform;
CREATE INDEX sellers_status_idx ON sellers.sellers (status, id);
GRANT SELECT, INSERT, UPDATE ON sellers.sellers TO sellers_rw;
--rollback DROP TABLE sellers.sellers;

--changeset claude:202612131300-2
--comment: Where a seller delivers (architecture doc: sellers pick the governorates they serve, and buyers see only offers that deliver to theirs): one row per governorate with how the seller ships there (its own vehicles or a courier) and the fee the buyer pays. region_code is a governorate from platform.regions, checked through Platform's interface rather than a foreign key across schemas. Offers keeps a copy from the seller events. The seller replaces the whole list in one call, so rows are never updated in place.
CREATE TABLE sellers.delivery_zones (
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id),
  region_code text NOT NULL,
  mode text NOT NULL,
  fee shared.money_amount NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_zones_pkey PRIMARY KEY (seller_id, region_code),
  CONSTRAINT delivery_zones_region_code_check CHECK (region_code ~ '^EG-[A-Z]{1,3}$'),
  CONSTRAINT delivery_zones_mode_check CHECK (mode IN ('courier', 'self')),
  CONSTRAINT delivery_zones_fee_check CHECK (fee >= 0)
);
GRANT SELECT, INSERT, DELETE ON sellers.delivery_zones TO sellers_rw;
--rollback DROP TABLE sellers.delivery_zones;

--changeset claude:202612131300-3
--comment: The seller's team: who may act for it. user_id points at identity.users without a foreign key, as modules own their tables; the person who applied is the owner. Rows outside the caller's memberships answer 404 (see "API", permissions). The platform's own store has no team: staff act for it through the admin routes.
CREATE TABLE sellers.members (
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id),
  user_id uuid NOT NULL,
  role text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT members_pkey PRIMARY KEY (seller_id, user_id),
  CONSTRAINT members_role_check CHECK (role IN ('owner', 'member'))
);
CREATE INDEX members_user_id_idx ON sellers.members (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON sellers.members TO sellers_rw;
--rollback DROP TABLE sellers.members;

--changeset claude:202612131300-4
--comment: Invitations to a seller's team, as organizations.invites: an owner (or staff, for a seller they created) gets a one-time code to pass on; whoever signs in and sends it joins with the invite's role. Only the SHA-256 of the code is stored. An invite is open until it is accepted, revoked or expires. No contact data is kept, so there is nothing to erase.
CREATE TABLE sellers.invites (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id),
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
CREATE INDEX invites_open_idx ON sellers.invites (seller_id) WHERE accepted_at IS NULL AND revoked_at IS NULL;
-- The app records an outcome; it never rewrites the code hash or the role.
GRANT SELECT, INSERT, UPDATE (accepted_by, accepted_at, revoked_at) ON sellers.invites TO sellers_rw;
--rollback DROP TABLE sellers.invites;

--changeset claude:202612131300-5
--comment: The history of a seller's status (architecture doc, "Core tables"): staff approve, suspend, reinstate and close; Commission and Settlements will suspend an unpaid seller (source settlement, no person behind it). A suspension carries the reason the seller reads. Append-only; sellers.status changes in the same transaction and only through these commands. changed_by points at identity.users without a foreign key.
CREATE TABLE sellers.status_changes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id),
  from_status text NOT NULL,
  to_status text NOT NULL,
  source text NOT NULL,
  changed_by uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT status_changes_from_status_check CHECK (from_status IN ('pending', 'active', 'suspended', 'closed')),
  CONSTRAINT status_changes_to_status_check CHECK (to_status IN ('pending', 'active', 'suspended', 'closed')),
  CONSTRAINT status_changes_distinct_check CHECK (from_status <> to_status),
  CONSTRAINT status_changes_source_check CHECK (source IN ('staff', 'settlement')),
  CONSTRAINT status_changes_changed_by_check CHECK (source <> 'staff' OR changed_by IS NOT NULL),
  CONSTRAINT status_changes_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT status_changes_suspension_reason_check CHECK (to_status <> 'suspended' OR reason IS NOT NULL)
);
CREATE INDEX status_changes_seller_idx ON sellers.status_changes (seller_id, created_at);
GRANT SELECT, INSERT ON sellers.status_changes TO sellers_rw;
--rollback DROP TABLE sellers.status_changes;
