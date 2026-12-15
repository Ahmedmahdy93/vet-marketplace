--liquibase formatted sql logicalFilePath:payments/202612151700_payments.sql

--changeset claude:202612151700-1
--comment: A seller's InstaPay account (spec, "Payments": InstaPay is paid to the seller, or to the platform for own stock): the InstaPay payment address (name@instapay) or the mobile number registered with InstaPay that buyers transfer to. A seller without a row, or whose address is null (turned off), takes cash on delivery only, and checkout refuses InstaPay for it. The row stays once made so version keeps counting the changes (the sequence of their audit events): every change is audited, since the address decides where buyers' money goes.
CREATE TABLE payments.instapay_accounts (
  seller_id uuid PRIMARY KEY,
  address text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL,
  CONSTRAINT instapay_accounts_address_check CHECK (address ~ '^([a-z0-9][a-z0-9._-]{0,62}@instapay|01[0125][0-9]{8})$'),
  CONSTRAINT instapay_accounts_version_check CHECK (version >= 1)
);
GRANT SELECT, INSERT, UPDATE (address, version, updated_at, updated_by) ON payments.instapay_accounts TO payments_rw;
--rollback DROP TABLE payments.instapay_accounts;

--changeset claude:202612151700-2
--comment: One payment per order (architecture doc, "Core tables": one live payment per order; the seller confirms it, or staff for own stock), opened in the checkout transaction that placed the order. amount is the order's total due; instapay_address is the seller's InstaPay address when the order was placed, so a later change never redirects an order's payment. status: pending until the money is in (confirmed by the seller or staff, or by the delivery step for a marketplace seller's cash on delivery), failed when the order ends before any money came in, refund_due when it ends after (closed_reason says how), refunded once the seller or staff gave it back. The app updates only the status columns, and version moves with each step.
CREATE TABLE payments.payments (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  order_id uuid NOT NULL,
  order_number text NOT NULL,
  checkout_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  seller_is_platform boolean NOT NULL,
  method text NOT NULL,
  amount shared.money_amount NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  instapay_address text,
  confirmed_at timestamptz,
  confirmed_by uuid,
  confirmed_by_kind text,
  closed_reason text,
  refunded_at timestamptz,
  refunded_by uuid,
  refund_reference text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payments_method_check CHECK (method IN ('cod', 'instapay')),
  CONSTRAINT payments_status_check CHECK (status IN ('pending', 'confirmed', 'failed', 'refund_due', 'refunded')),
  CONSTRAINT payments_amount_check CHECK (amount > 0 AND amount = round(amount, 2)),
  CONSTRAINT payments_instapay_check CHECK ((method = 'instapay') = (instapay_address IS NOT NULL)),
  CONSTRAINT payments_confirmed_check CHECK ((status IN ('confirmed', 'refund_due', 'refunded')) = (confirmed_at IS NOT NULL AND confirmed_by_kind IS NOT NULL)),
  CONSTRAINT payments_confirmed_by_kind_check CHECK (confirmed_by_kind IN ('seller', 'staff', 'delivery')),
  CONSTRAINT payments_closed_check CHECK ((status IN ('failed', 'refund_due', 'refunded')) = (closed_reason IS NOT NULL)),
  CONSTRAINT payments_closed_reason_check CHECK (closed_reason IN ('order_rejected', 'order_cancelled', 'delivery_failed')),
  CONSTRAINT payments_refunded_check CHECK ((status = 'refunded') = (refunded_at IS NOT NULL)),
  CONSTRAINT payments_refund_reference_check CHECK (refund_reference ~ '^[!-~]([ -~]{0,98}[!-~])?$'),
  CONSTRAINT payments_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX payments_live_order_key ON payments.payments (order_id) WHERE status <> 'failed';
CREATE INDEX payments_order_idx ON payments.payments (order_id);
CREATE INDEX payments_seller_idx ON payments.payments (seller_id, id);
CREATE INDEX payments_organization_idx ON payments.payments (organization_id, id);
CREATE INDEX payments_status_idx ON payments.payments (status, id);
GRANT SELECT, INSERT, UPDATE (status, confirmed_at, confirmed_by, confirmed_by_kind, closed_reason, refunded_at, refunded_by, refund_reference, version, updated_at) ON payments.payments TO payments_rw;
--rollback DROP TABLE payments.payments;

--changeset claude:202612151700-3
--comment: Payment proofs (architecture doc: one row per upload, each accepted, or rejected with a reason): what the buyer sends after an InstaPay transfer, the transfer's reference, a screenshot or PDF of it (a payment_proof upload, private in the bucket), or both. Confirming the payment accepts the proofs waiting; rejecting one says why, and the buyer can send another. Rows are inserted once; only the review columns change, once.
CREATE TABLE payments.payment_proofs (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  payment_id uuid NOT NULL REFERENCES payments.payments (id),
  reference text,
  storage_key text,
  content_type text,
  size_bytes integer,
  submitted_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'submitted',
  reviewed_at timestamptz,
  reviewed_by uuid,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_proofs_status_check CHECK (status IN ('submitted', 'accepted', 'rejected')),
  CONSTRAINT payment_proofs_evidence_check CHECK (reference IS NOT NULL OR storage_key IS NOT NULL),
  CONSTRAINT payment_proofs_reference_check CHECK (reference ~ '^[!-~]([ -~]{0,98}[!-~])?$'),
  CONSTRAINT payment_proofs_file_check CHECK ((storage_key IS NULL AND content_type IS NULL AND size_bytes IS NULL) OR (storage_key IS NOT NULL AND content_type IS NOT NULL AND size_bytes > 0)),
  CONSTRAINT payment_proofs_review_check CHECK ((status = 'submitted') = (reviewed_at IS NULL)),
  CONSTRAINT payment_proofs_rejection_check CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)),
  CONSTRAINT payment_proofs_rejection_reason_check CHECK (char_length(rejection_reason) BETWEEN 1 AND 500),
  CONSTRAINT payment_proofs_storage_key_key UNIQUE (storage_key)
);
CREATE INDEX payment_proofs_payment_idx ON payments.payment_proofs (payment_id);
GRANT SELECT, INSERT, UPDATE (status, reviewed_at, reviewed_by, rejection_reason) ON payments.payment_proofs TO payments_rw;
--rollback DROP TABLE payments.payment_proofs;

--changeset claude:202612151700-4
--comment: Idempotency keys for the payment operations a retry must not repeat (architecture doc, "Error handling"): a buyer's proof upload. Same shape as every module's: the response is kept 24 hours and replayed for the same request, and the shared cleanup job deletes older rows.
CREATE TABLE payments.idempotency_keys (
  caller uuid NOT NULL,
  operation text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  response_status smallint NOT NULL,
  response_body json NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT idempotency_keys_pkey PRIMARY KEY (caller, operation, idempotency_key),
  CONSTRAINT idempotency_keys_key_check CHECK (idempotency_key ~ '^[!-~]{8,255}$'),
  CONSTRAINT idempotency_keys_request_hash_check CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT idempotency_keys_status_check CHECK (response_status BETWEEN 200 AND 299)
);
CREATE INDEX idempotency_keys_created_idx ON payments.idempotency_keys (created_at);
GRANT SELECT, INSERT, DELETE ON payments.idempotency_keys TO payments_rw;
--rollback DROP TABLE payments.idempotency_keys;
