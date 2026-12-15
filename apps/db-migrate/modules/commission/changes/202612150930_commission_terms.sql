--liquibase formatted sql logicalFilePath:commission/202612150930_commission_terms.sql

--changeset claude:202612150930-1
--comment: Commission agreements (see "Commission history" in the architecture doc): the percent the platform keeps of a seller's sales, per seller and either for one product category or for all of them (category_id NULL). Rows are history, never rewritten: a change ends the row in effect and inserts its successor from that moment, and a row planned for later is withdrawn by ending it where it starts (an empty period that never applies). The two exclusion constraints keep the periods of one seller and category, and of one seller's all-categories rows, from overlapping; the app role may only end a row, and version counts the times its end moved (the sequence of its audit events).
CREATE TABLE commission.agreements (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL,
  category_id uuid,
  commission_percent shared.percent NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  version bigint NOT NULL DEFAULT 1,
  CONSTRAINT agreements_period_check CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CONSTRAINT agreements_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT agreements_category_no_overlap EXCLUDE USING gist (seller_id WITH =, category_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (category_id IS NOT NULL),
  CONSTRAINT agreements_all_categories_no_overlap EXCLUDE USING gist (seller_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (category_id IS NULL)
);
CREATE INDEX agreements_seller_idx ON commission.agreements (seller_id, starts_at);
GRANT SELECT, INSERT, UPDATE (ends_at, updated_by, version) ON commission.agreements TO commission_rw;
--rollback DROP TABLE commission.agreements;

--changeset claude:202612150930-2
--comment: Promo periods: a time in which one percent (0% at launch) replaces every agreement of the seller. Approving a seller inserts one from the platform settings; staff may add or end them. Same history rules as agreements.
CREATE TABLE commission.promo_periods (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL,
  commission_percent shared.percent NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  version bigint NOT NULL DEFAULT 1,
  CONSTRAINT promo_periods_period_check CHECK (ends_at >= starts_at),
  CONSTRAINT promo_periods_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT promo_periods_no_overlap EXCLUDE USING gist (seller_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
);
CREATE INDEX promo_periods_seller_idx ON commission.promo_periods (seller_id, starts_at);
GRANT SELECT, INSERT, UPDATE (ends_at, updated_by, version) ON commission.promo_periods TO commission_rw;
--rollback DROP TABLE commission.promo_periods;

--changeset claude:202612150930-3 splitStatements:false
--comment: The history guard of both tables: a period that has already ended never changes, and an end can only be set to a moment from now on (the transaction's time, to the millisecond the application reads it at), so no past commission can be rewritten. Rejections raise the named check violation <table>_history_check, which the API maps to 409 commission.period_closed.
CREATE OR REPLACE FUNCTION commission.guard_period_history() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at THEN
    RETURN NEW;
  END IF;
  IF OLD.ends_at IS NOT NULL AND OLD.ends_at <= now() THEN
    RAISE EXCEPTION 'a commission period that has ended cannot change'
      USING ERRCODE = 'check_violation', SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, CONSTRAINT = TG_TABLE_NAME || '_history_check';
  END IF;
  IF NEW.ends_at IS NULL OR NEW.ends_at < date_trunc('milliseconds', now()) THEN
    RAISE EXCEPTION 'a commission period can only end from now on'
      USING ERRCODE = 'check_violation', SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, CONSTRAINT = TG_TABLE_NAME || '_history_check';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER agreements_history_guard BEFORE UPDATE ON commission.agreements
  FOR EACH ROW EXECUTE FUNCTION commission.guard_period_history();
CREATE TRIGGER promo_periods_history_guard BEFORE UPDATE ON commission.promo_periods
  FOR EACH ROW EXECUTE FUNCTION commission.guard_period_history();
--rollback DROP TRIGGER promo_periods_history_guard ON commission.promo_periods;
--rollback DROP TRIGGER agreements_history_guard ON commission.agreements;
--rollback DROP FUNCTION commission.guard_period_history();
