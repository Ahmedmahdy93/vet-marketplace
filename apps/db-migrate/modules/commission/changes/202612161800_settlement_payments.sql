--liquibase formatted sql logicalFilePath:commission/202612161800_settlement_payments.sql

--changeset claude:202612161800-1
--comment: Statement adjustments (architecture doc, "Core tables" and "Monthly settlement": claims and corrections recorded since the last statement are attached to the next one; "Money": signed, whole piastres). claim_refund: the commission the platform took on what a store refunded for a closed claim, credited back (negative), one row per claim at most (statement_adjustments_claim_key: no claim credited twice), with the claim's and order's numbers, the refund and the percent the order froze so a statement explains it. correction: an amount staff set with their reason. carried_credit: a statement whose credits passed its commission ends at zero and carries the rest to the next one, as a positive row on it and a negative row (carried_from_statement_id) that waits. statement_id stays null until the statement of the month the row was recorded in (or a later one) takes it; the guard trigger then lets nothing change. Rows are inserted and read; the one update is attaching to a statement, once.
CREATE TABLE commission.statement_adjustments (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL,
  kind text NOT NULL,
  amount shared.money_amount NOT NULL,
  reason text,
  claim_id uuid,
  claim_number text,
  order_number text,
  refund_amount shared.money_amount,
  commission_percent shared.percent,
  carried_from_statement_id uuid REFERENCES commission.settlement_statements (id),
  recorded_by uuid,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  statement_id uuid REFERENCES commission.settlement_statements (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT statement_adjustments_claim_key UNIQUE (claim_id),
  CONSTRAINT statement_adjustments_kind_check CHECK (kind IN ('claim_refund', 'correction', 'carried_credit')),
  CONSTRAINT statement_adjustments_amount_check CHECK (amount <> 0 AND amount = round(amount, 2)),
  CONSTRAINT statement_adjustments_claim_check CHECK ((kind = 'claim_refund') = (claim_id IS NOT NULL) AND (claim_id IS NULL) = (claim_number IS NULL) AND (claim_id IS NULL) = (order_number IS NULL) AND (claim_id IS NULL) = (refund_amount IS NULL) AND (claim_id IS NULL) = (commission_percent IS NULL)),
  CONSTRAINT statement_adjustments_claim_refund_check CHECK (kind <> 'claim_refund' OR (amount < 0 AND refund_amount > 0 AND refund_amount = round(refund_amount, 2))),
  CONSTRAINT statement_adjustments_correction_check CHECK (kind <> 'correction' OR (recorded_by IS NOT NULL AND reason IS NOT NULL)),
  CONSTRAINT statement_adjustments_reason_check CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 500),
  CONSTRAINT statement_adjustments_carried_check CHECK ((carried_from_statement_id IS NOT NULL) = (kind = 'carried_credit' AND amount < 0) AND (kind <> 'carried_credit' OR amount < 0 OR statement_id IS NOT NULL)),
  CONSTRAINT statement_adjustments_claim_number_check CHECK (claim_number IS NULL OR claim_number ~ '^[0-9]+$'),
  CONSTRAINT statement_adjustments_order_number_check CHECK (order_number IS NULL OR order_number ~ '^[0-9]+-[0-9]+$')
);
CREATE INDEX statement_adjustments_waiting_idx ON commission.statement_adjustments (seller_id, recorded_at) WHERE statement_id IS NULL;
CREATE INDEX statement_adjustments_statement_idx ON commission.statement_adjustments (statement_id, recorded_at);
CREATE INDEX statement_adjustments_carried_from_idx ON commission.statement_adjustments (carried_from_statement_id) WHERE carried_from_statement_id IS NOT NULL;
GRANT SELECT, INSERT, UPDATE (statement_id) ON commission.statement_adjustments TO commission_rw;
--rollback DROP TABLE commission.statement_adjustments;

--changeset claude:202612161800-2 splitStatements:false
--comment: The guard of statement adjustments (architecture doc, "Append-only": the one update is attaching an adjustment to its statement once). An adjustment on a statement never changes again; a rejection raises the check violation statement_adjustments_history_check.
CREATE OR REPLACE FUNCTION commission.guard_statement_adjustment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.statement_id IS NOT NULL OR NEW.statement_id IS NULL THEN
    RAISE EXCEPTION 'an adjustment joins one statement once and never changes after'
      USING ERRCODE = 'check_violation', SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, CONSTRAINT = 'statement_adjustments_history_check';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER statement_adjustments_history_guard BEFORE UPDATE ON commission.statement_adjustments
  FOR EACH ROW EXECUTE FUNCTION commission.guard_statement_adjustment();
--rollback DROP TRIGGER statement_adjustments_history_guard ON commission.statement_adjustments;
--rollback DROP FUNCTION commission.guard_statement_adjustment();

--changeset claude:202612161800-3
--comment: Settlement payments (architecture doc, "Core tables": staff record payments, and reversals of mistyped ones, against a statement; a payment is positive, a reversal negative with a target; "Amount paid" is the sum of the rows, never stored). A payment has the method and the Cairo day the money arrived and an optional reference (the transfer's number); a reversal names the payment it takes back (settlement_payments_reverses_key: once) and says why. Insert and read only.
CREATE TABLE commission.settlement_payments (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  statement_id uuid NOT NULL REFERENCES commission.settlement_statements (id),
  seller_id uuid NOT NULL,
  kind text NOT NULL,
  amount shared.money_amount NOT NULL,
  method text,
  reference text,
  received_on date,
  reverses_payment_id uuid REFERENCES commission.settlement_payments (id),
  reason text,
  recorded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settlement_payments_reverses_key UNIQUE (reverses_payment_id),
  CONSTRAINT settlement_payments_kind_check CHECK (kind IN ('payment', 'reversal')),
  CONSTRAINT settlement_payments_amount_check CHECK (amount = round(amount, 2) AND (kind <> 'payment' OR amount > 0) AND (kind <> 'reversal' OR amount < 0)),
  CONSTRAINT settlement_payments_reversal_check CHECK ((kind = 'reversal') = (reverses_payment_id IS NOT NULL) AND (kind = 'reversal') = (reason IS NOT NULL)),
  CONSTRAINT settlement_payments_payment_check CHECK ((kind = 'payment') = (method IS NOT NULL) AND (kind = 'payment') = (received_on IS NOT NULL)),
  CONSTRAINT settlement_payments_method_check CHECK (method IN ('instapay', 'bank_transfer', 'cash')),
  CONSTRAINT settlement_payments_reference_check CHECK (reference IS NULL OR char_length(reference) BETWEEN 1 AND 120),
  CONSTRAINT settlement_payments_reason_check CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 500)
);
CREATE INDEX settlement_payments_statement_idx ON commission.settlement_payments (statement_id, created_at);
CREATE INDEX settlement_payments_seller_idx ON commission.settlement_payments (seller_id, id);
GRANT SELECT, INSERT ON commission.settlement_payments TO commission_rw;
--rollback DROP TABLE commission.settlement_payments;

--changeset claude:202612161800-4
--comment: A statement past its due date and the platform's settlementGraceDays with money still due is overdue (architecture doc, "Monthly settlement": SettlementOverdue, and Sellers suspends the store). overdue_at is when the worker found it so; it stays as history once the statement is paid. A statement's credits never take it below zero (a surplus is carried to the next one), so total_due is never negative.
ALTER TABLE commission.settlement_statements ADD COLUMN overdue_at timestamptz;
ALTER TABLE commission.settlement_statements ADD CONSTRAINT settlement_statements_overdue_check CHECK (overdue_at IS NULL OR overdue_at >= issued_at);
ALTER TABLE commission.settlement_statements ADD CONSTRAINT settlement_statements_total_due_check CHECK (total_due >= 0);
GRANT UPDATE (overdue_at) ON commission.settlement_statements TO commission_rw;
--rollback REVOKE UPDATE (overdue_at) ON commission.settlement_statements FROM commission_rw;
--rollback ALTER TABLE commission.settlement_statements DROP CONSTRAINT settlement_statements_total_due_check;
--rollback ALTER TABLE commission.settlement_statements DROP CONSTRAINT settlement_statements_overdue_check;
--rollback ALTER TABLE commission.settlement_statements DROP COLUMN overdue_at;

--changeset claude:202612161800-5 runInTransaction:false
--comment: The index the daily overdue job walks (open statements by due date), built without locking the statements table (the concurrent index pattern of the changelog lint).
SET lock_timeout = '10min';
DROP INDEX CONCURRENTLY IF EXISTS commission.settlement_statements_open_idx;
CREATE INDEX CONCURRENTLY settlement_statements_open_idx ON commission.settlement_statements (due_date, id) WHERE status = 'open';
RESET lock_timeout;
--rollback DROP INDEX CONCURRENTLY IF EXISTS commission.settlement_statements_open_idx;

--changeset claude:202612161800-6
--comment: A seller's settlement standing: how many of its statements are overdue now, numbered by version so Sellers applies the latest one only (architecture doc, "Modules and boundaries": the sequence rule). Every step that makes a statement overdue or settles or reopens one locks the row, counts again and publishes the count with the version.
CREATE TABLE commission.seller_standings (
  seller_id uuid PRIMARY KEY,
  overdue_count integer NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seller_standings_overdue_count_check CHECK (overdue_count >= 0),
  CONSTRAINT seller_standings_version_check CHECK (version >= 1)
);
GRANT SELECT, INSERT, UPDATE (overdue_count, version, updated_at) ON commission.seller_standings TO commission_rw;
--rollback DROP TABLE commission.seller_standings;

--changeset claude:202612161800-7
--comment: Idempotency keys for the settlement operations a retry must not repeat (architecture doc, "Error handling": settlement payments need an Idempotency-Key). Same shape as every module's: the response is kept 24 hours and replayed for the same request, and the shared cleanup job deletes older rows.
CREATE TABLE commission.idempotency_keys (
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
CREATE INDEX idempotency_keys_created_idx ON commission.idempotency_keys (created_at);
GRANT SELECT, INSERT, DELETE ON commission.idempotency_keys TO commission_rw;
--rollback DROP TABLE commission.idempotency_keys;
