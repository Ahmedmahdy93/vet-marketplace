--liquibase formatted sql logicalFilePath:claims/202612161600_claims.sql

--changeset claude:202612161600-1
--comment: Claims on defective or expired items (spec, "Returns": "the buyer opens a claim with photos within the claim window; the seller resolves it; admin can step in if there is a dispute"; architecture doc, "Core tables": claims). One claim names one delivered order line and how many of its packs are faulty. The number is what people quote on the phone (from 1001). The order's facts a claim needs are copied when it is opened: the buyer's and the store's names as the order froze them, the order number, the price paid per pack (a refund is at most the packs claimed at that price) and the line's commission percent (Commission credits the commission on a refund). A claim is open until the store answers: refund (with the amount), replace, or rejected (with a reason); resolved until the buyer disputes the answer or dispute_by passes; disputed until staff decide; closed for good once the answer stands or staff decided; withdrawn when the buyer took it back while open. One claim per order line is in progress at a time. The app changes only the status columns, and version moves with each step (the sequence of the claim's events).
CREATE SEQUENCE claims.claim_numbers_seq AS bigint START WITH 1001;
CREATE TABLE claims.claims (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  number bigint NOT NULL DEFAULT nextval('claims.claim_numbers_seq'),
  organization_id uuid NOT NULL,
  organization_name text NOT NULL,
  opened_by uuid NOT NULL,
  seller_id uuid NOT NULL,
  seller_name text NOT NULL,
  seller_is_platform boolean NOT NULL,
  order_id uuid NOT NULL,
  order_number text NOT NULL,
  order_line_id uuid NOT NULL,
  product_id uuid NOT NULL,
  unit_price shared.money_amount NOT NULL,
  commission_percent shared.percent NOT NULL,
  kind text NOT NULL,
  quantity integer NOT NULL,
  description text NOT NULL,
  description_language_code text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution text,
  refund_amount shared.money_amount,
  resolution_note text,
  resolution_note_language_code text,
  resolved_by_kind text,
  resolved_by uuid,
  resolved_at timestamptz,
  dispute_reason text,
  dispute_reason_language_code text,
  disputed_at timestamptz,
  answer_by timestamptz NOT NULL,
  dispute_by timestamptz,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT claims_number_key UNIQUE (number),
  CONSTRAINT claims_organization_name_check CHECK (char_length(organization_name) BETWEEN 1 AND 200),
  CONSTRAINT claims_seller_name_check CHECK (char_length(seller_name) BETWEEN 1 AND 200),
  CONSTRAINT claims_unit_price_check CHECK (unit_price > 0),
  CONSTRAINT claims_kind_check CHECK (kind IN ('defective', 'expired')),
  CONSTRAINT claims_quantity_check CHECK (quantity BETWEEN 1 AND 100000),
  CONSTRAINT claims_description_check CHECK (char_length(description) BETWEEN 1 AND 2000),
  CONSTRAINT claims_description_language_code_check CHECK (description_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT claims_status_check CHECK (status IN ('open', 'resolved', 'disputed', 'closed', 'withdrawn')),
  CONSTRAINT claims_resolution_check CHECK (resolution IN ('refund', 'replace', 'rejected')),
  CONSTRAINT claims_resolved_check CHECK ((resolution IS NULL) = (resolved_at IS NULL) AND (resolution IS NULL) = (resolved_by_kind IS NULL) AND (resolution IS NULL) = (resolved_by IS NULL)),
  CONSTRAINT claims_resolved_by_kind_check CHECK (resolved_by_kind IN ('seller', 'staff')),
  CONSTRAINT claims_answered_status_check CHECK (status NOT IN ('resolved', 'closed') OR resolution IS NOT NULL),
  CONSTRAINT claims_unanswered_status_check CHECK (status NOT IN ('open', 'withdrawn') OR resolution IS NULL),
  CONSTRAINT claims_refund_check CHECK (coalesce(resolution = 'refund', false) = (refund_amount IS NOT NULL)),
  CONSTRAINT claims_refund_amount_check CHECK (refund_amount > 0 AND refund_amount = round(refund_amount, 2) AND refund_amount <= unit_price * quantity),
  CONSTRAINT claims_rejection_reason_check CHECK (resolution IS DISTINCT FROM 'rejected' OR resolution_note IS NOT NULL),
  CONSTRAINT claims_resolution_note_check CHECK (resolution_note IS NULL OR char_length(resolution_note) BETWEEN 1 AND 1000),
  CONSTRAINT claims_resolution_note_language_check CHECK ((resolution_note IS NULL) = (resolution_note_language_code IS NULL)),
  CONSTRAINT claims_resolution_note_language_code_check CHECK (resolution_note_language_code IS NULL OR resolution_note_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT claims_dispute_check CHECK ((dispute_reason IS NULL) = (disputed_at IS NULL) AND (dispute_reason IS NULL) = (dispute_reason_language_code IS NULL)),
  CONSTRAINT claims_dispute_reason_check CHECK (dispute_reason IS NULL OR char_length(dispute_reason) BETWEEN 1 AND 1000),
  CONSTRAINT claims_dispute_reason_language_code_check CHECK (dispute_reason_language_code IS NULL OR dispute_reason_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT claims_disputed_status_check CHECK (status <> 'disputed' OR disputed_at IS NOT NULL),
  CONSTRAINT claims_dispute_by_check CHECK (status <> 'resolved' OR dispute_by IS NOT NULL),
  CONSTRAINT claims_closed_check CHECK ((status IN ('closed', 'withdrawn')) = (closed_at IS NOT NULL)),
  CONSTRAINT claims_answer_by_check CHECK (answer_by > created_at),
  CONSTRAINT claims_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX claims_line_in_progress_key ON claims.claims (order_line_id) WHERE status IN ('open', 'resolved', 'disputed');
CREATE INDEX claims_order_line_idx ON claims.claims (order_line_id);
CREATE INDEX claims_organization_idx ON claims.claims (organization_id, id);
CREATE INDEX claims_seller_idx ON claims.claims (seller_id, id);
CREATE INDEX claims_status_idx ON claims.claims (status, id);
CREATE INDEX claims_resolved_dispute_by_idx ON claims.claims (dispute_by) WHERE status = 'resolved';
GRANT SELECT, INSERT, UPDATE (status, resolution, refund_amount, resolution_note, resolution_note_language_code, resolved_by_kind, resolved_by, resolved_at, dispute_reason, dispute_reason_language_code, disputed_at, dispute_by, closed_at, version, updated_at) ON claims.claims TO claims_rw;
GRANT USAGE ON SEQUENCE claims.claim_numbers_seq TO claims_rw;
--rollback DROP TABLE claims.claims;
--rollback DROP SEQUENCE claims.claim_numbers_seq;

--changeset claude:202612161600-2
--comment: A claim's photos (architecture doc: claim_photos, append-only): up to five claim_photo uploads, in the order the buyer sent them. Only the key is stored with what the bucket said about the file; the files are private and read through signed links. A file belongs to one claim.
CREATE TABLE claims.claim_photos (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  claim_id uuid NOT NULL REFERENCES claims.claims (id),
  position smallint NOT NULL,
  storage_key text NOT NULL,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT claim_photos_position_key UNIQUE (claim_id, position),
  CONSTRAINT claim_photos_storage_key_key UNIQUE (storage_key),
  CONSTRAINT claim_photos_position_check CHECK (position BETWEEN 1 AND 5),
  CONSTRAINT claim_photos_size_bytes_check CHECK (size_bytes >= 0)
);
GRANT SELECT, INSERT ON claims.claim_photos TO claims_rw;
--rollback DROP TABLE claims.claim_photos;

--changeset claude:202612161600-3
--comment: Every step of a claim, oldest first (like orders.status_changes): who took it (the buyer's member, the store's team, staff, or the system when an answer stood), the answer it gave and the words that went with it (the store's note or reason, the buyer's dispute, staff's reason). The claim row keeps only the latest answer, so a store's first offer stays readable here after staff decided otherwise. Append-only.
CREATE TABLE claims.status_changes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  claim_id uuid NOT NULL REFERENCES claims.claims (id),
  from_status text,
  to_status text NOT NULL,
  actor_kind text NOT NULL,
  changed_by uuid,
  resolution text,
  refund_amount shared.money_amount,
  note text,
  note_language_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT status_changes_from_status_check CHECK (from_status IN ('open', 'resolved', 'disputed')),
  CONSTRAINT status_changes_to_status_check CHECK (to_status IN ('open', 'resolved', 'disputed', 'closed', 'withdrawn')),
  CONSTRAINT status_changes_first_check CHECK ((from_status IS NULL) = (to_status = 'open')),
  CONSTRAINT status_changes_actor_kind_check CHECK (actor_kind IN ('buyer', 'seller', 'staff', 'system')),
  CONSTRAINT status_changes_changed_by_check CHECK ((actor_kind = 'system') = (changed_by IS NULL)),
  CONSTRAINT status_changes_resolution_check CHECK (resolution IN ('refund', 'replace', 'rejected')),
  CONSTRAINT status_changes_refund_check CHECK (coalesce(resolution = 'refund', false) = (refund_amount IS NOT NULL)),
  CONSTRAINT status_changes_refund_amount_check CHECK (refund_amount > 0 AND refund_amount = round(refund_amount, 2)),
  CONSTRAINT status_changes_note_check CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000),
  CONSTRAINT status_changes_note_language_check CHECK ((note IS NULL) = (note_language_code IS NULL)),
  CONSTRAINT status_changes_note_language_code_check CHECK (note_language_code IS NULL OR note_language_code ~ '^[a-z]{2}$')
);
CREATE INDEX status_changes_claim_idx ON claims.status_changes (claim_id, created_at);
GRANT SELECT, INSERT ON claims.status_changes TO claims_rw;
--rollback DROP TABLE claims.status_changes;
