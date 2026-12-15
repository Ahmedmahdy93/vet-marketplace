--liquibase formatted sql logicalFilePath:commission/202612152000_statements.sql

--changeset claude:202612152000-1
--comment: Monthly settlement statements (architecture doc, "Monthly settlement"; spec, "Settlements": the seller collects the buyer's money and pays the platform its commission once a month). One per marketplace seller and Cairo calendar month (period_month, its first day), so a rerun of the month's job never issues a second: the commission of the seller's order lines that closed by the month's end and were on no earlier statement (summed as the orders stored them, never rounded again), the adjustments (claims and corrections arrive with Phase 8; zero until then), VAT on the commission at the standard rate of the issue day (vat_percent null while no rate is on record) and the total due by due_date. sales_total sums the lines' totals, what the seller sold. seller_name is the store name when the statement was issued. status: open while money is due, settled once nothing is (a month whose commission was nothing, as in the launch promotion, is settled when issued; payments come with Phase 8). Rows are inserted once; only status, version and updated_at may change.
CREATE TABLE commission.settlement_statements (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL,
  seller_name text NOT NULL,
  period_month date NOT NULL,
  line_count integer NOT NULL,
  sales_total shared.money_amount NOT NULL,
  commission_total shared.money_amount NOT NULL,
  adjustments_total shared.money_amount NOT NULL DEFAULT 0,
  vat_percent shared.percent,
  vat_amount shared.money_amount NOT NULL,
  total_due shared.money_amount NOT NULL,
  due_date date NOT NULL,
  status text NOT NULL,
  issued_at timestamptz NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settlement_statements_seller_month_key UNIQUE (seller_id, period_month),
  CONSTRAINT settlement_statements_month_check CHECK (extract(day FROM period_month) = 1),
  CONSTRAINT settlement_statements_line_count_check CHECK (line_count >= 0),
  CONSTRAINT settlement_statements_amounts_check CHECK (sales_total >= 0 AND commission_total >= 0 AND commission_total = round(commission_total, 2) AND adjustments_total = round(adjustments_total, 2) AND vat_amount = round(vat_amount, 2)),
  CONSTRAINT settlement_statements_total_check CHECK (total_due = commission_total + adjustments_total + vat_amount),
  CONSTRAINT settlement_statements_vat_check CHECK (vat_percent IS NOT NULL OR vat_amount = 0),
  CONSTRAINT settlement_statements_due_date_check CHECK (due_date > period_month),
  CONSTRAINT settlement_statements_status_check CHECK (status IN ('open', 'settled')),
  CONSTRAINT settlement_statements_seller_name_check CHECK (length(seller_name) BETWEEN 1 AND 200),
  CONSTRAINT settlement_statements_version_check CHECK (version >= 1)
);
CREATE INDEX settlement_statements_seller_idx ON commission.settlement_statements (seller_id, id);
CREATE INDEX settlement_statements_month_idx ON commission.settlement_statements (period_month, id);
CREATE INDEX settlement_statements_status_idx ON commission.settlement_statements (status, id);
GRANT SELECT, INSERT, UPDATE (status, version, updated_at) ON commission.settlement_statements TO commission_rw;
--rollback DROP TABLE commission.settlement_statements;

--changeset claude:202612152000-2
--comment: Statement lines (architecture doc, "Monthly settlement": one row per order line, its stored commission summed without rounding again; "Order line snapshot": the source is the promo period or agreement that set the percent, so a statement explains every line). The lines of a marketplace seller's orders copied from orders.OrderClosed as the order froze them: the price charged, the line total, the commission percent and amount, and what set the percent, with the delivery and closing times. statement_id stays null until the statement of the month the line closed in (or, for a line that arrived after its month's statement, the next one) takes it; the guard trigger then lets nothing about the line change. The platform's own store has no lines: own stock is collected directly.
CREATE TABLE commission.statement_lines (
  order_line_id uuid PRIMARY KEY,
  order_id uuid NOT NULL,
  order_number text NOT NULL,
  seller_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity integer NOT NULL,
  unit_price shared.money_amount NOT NULL,
  line_total shared.money_amount NOT NULL,
  commission_percent shared.percent NOT NULL,
  commission_amount shared.money_amount NOT NULL,
  commission_source_kind text NOT NULL,
  commission_source_id uuid,
  delivered_at timestamptz NOT NULL,
  closed_at timestamptz NOT NULL,
  statement_id uuid REFERENCES commission.settlement_statements (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT statement_lines_order_number_check CHECK (order_number ~ '^[0-9]+-[0-9]+$'),
  CONSTRAINT statement_lines_quantity_check CHECK (quantity > 0),
  CONSTRAINT statement_lines_amounts_check CHECK (unit_price >= 0 AND line_total >= 0 AND commission_amount >= 0 AND commission_amount = round(commission_amount, 2)),
  CONSTRAINT statement_lines_source_check CHECK (commission_source_kind IN ('promo', 'agreement', 'default') AND (commission_source_kind = 'default') = (commission_source_id IS NULL)),
  CONSTRAINT statement_lines_closed_check CHECK (closed_at >= delivered_at)
);
CREATE INDEX statement_lines_unbilled_idx ON commission.statement_lines (seller_id, closed_at) WHERE statement_id IS NULL;
CREATE INDEX statement_lines_statement_idx ON commission.statement_lines (statement_id, closed_at);
GRANT SELECT, INSERT, UPDATE (statement_id) ON commission.statement_lines TO commission_rw;
--rollback DROP TABLE commission.statement_lines;

--changeset claude:202612152000-3 splitStatements:false
--comment: The guard of statement lines (architecture doc, "Append-only": statement lines are inserted and read; the one update is attaching to a statement, once). A line on a statement never changes again; a rejection raises the check violation statement_lines_history_check.
CREATE OR REPLACE FUNCTION commission.guard_statement_line() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.statement_id IS NOT NULL OR NEW.statement_id IS NULL THEN
    RAISE EXCEPTION 'a statement line joins one statement once and never changes after'
      USING ERRCODE = 'check_violation', SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, CONSTRAINT = 'statement_lines_history_check';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER statement_lines_history_guard BEFORE UPDATE ON commission.statement_lines
  FOR EACH ROW EXECUTE FUNCTION commission.guard_statement_line();
--rollback DROP TRIGGER statement_lines_history_guard ON commission.statement_lines;
--rollback DROP FUNCTION commission.guard_statement_line();
