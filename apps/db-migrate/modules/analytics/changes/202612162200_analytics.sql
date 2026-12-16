--liquibase formatted sql logicalFilePath:analytics/202612162200_analytics.sql

--changeset claude:202612162200-1
--comment: The event inbox and archive (architecture doc, "Analytics"): every event the outbox relay hands Analytics, stored by its id and committed before anything is projected from it, kept 25 months. The projector (worker job analytics.project) takes the rows in the order the events happened, projects each in its own transaction and sets projected_at; a failed try counts in attempts, keeps the error and waits until next_attempt_at, and after the last attempt the row waits for a replay. The payload is the event's own: ids, codes, amounts and the names of products, categories and stores, never people's contact data.
CREATE TABLE analytics.domain_events (
  event_id uuid PRIMARY KEY,
  event_type text NOT NULL,
  schema_version smallint NOT NULL,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  sequence_number bigint NOT NULL,
  payload jsonb NOT NULL,
  actor jsonb,
  request_context jsonb,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  projected_at timestamptz,
  attempts smallint NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error text,
  CONSTRAINT domain_events_event_type_check CHECK (event_type ~ '^[a-z]+\.[A-Z][A-Za-z0-9]*$'),
  CONSTRAINT domain_events_attempts_check CHECK (attempts >= 0),
  CONSTRAINT domain_events_last_error_check CHECK (char_length(last_error) <= 2000),
  CONSTRAINT domain_events_projected_check CHECK (projected_at IS NULL OR last_error IS NULL)
);
CREATE INDEX domain_events_waiting_idx ON analytics.domain_events (occurred_at, event_id) WHERE projected_at IS NULL;
CREATE INDEX domain_events_occurred_at_idx ON analytics.domain_events (occurred_at);
GRANT SELECT, INSERT, UPDATE (projected_at, attempts, next_attempt_at, last_error), DELETE ON analytics.domain_events TO analytics_rw;
--rollback DROP TABLE analytics.domain_events;

--changeset claude:202612162200-2
--comment: Read copies of the names reports show (architecture doc, "Analytics": read copies of product, category and seller names), kept from Sellers' and Catalog's events by the sequence rule: a copy applies only an event whose sequence number is higher than the one it holds. Names are kept in every language the event carried. A rebuild empties and refills them.
CREATE TABLE analytics.sellers (
  seller_id uuid PRIMARY KEY,
  store_name text NOT NULL,
  is_platform boolean NOT NULL,
  status text NOT NULL,
  region_code text NOT NULL,
  source_sequence bigint NOT NULL
);
CREATE TABLE analytics.products (
  product_id uuid PRIMARY KEY,
  category_id uuid,
  brand_id uuid,
  status text NOT NULL,
  deleted boolean NOT NULL,
  merged_into_id uuid,
  source_sequence bigint NOT NULL
);
CREATE TABLE analytics.product_names (
  product_id uuid NOT NULL,
  language_code text NOT NULL,
  name text NOT NULL,
  CONSTRAINT product_names_pkey PRIMARY KEY (product_id, language_code),
  CONSTRAINT product_names_product_fkey FOREIGN KEY (product_id) REFERENCES analytics.products (product_id) ON DELETE CASCADE
);
CREATE TABLE analytics.categories (
  category_id uuid PRIMARY KEY,
  parent_id uuid,
  deleted boolean NOT NULL,
  source_sequence bigint NOT NULL
);
CREATE TABLE analytics.category_names (
  category_id uuid NOT NULL,
  language_code text NOT NULL,
  name text NOT NULL,
  CONSTRAINT category_names_pkey PRIMARY KEY (category_id, language_code),
  CONSTRAINT category_names_category_fkey FOREIGN KEY (category_id) REFERENCES analytics.categories (category_id) ON DELETE CASCADE
);
GRANT SELECT, INSERT, UPDATE, DELETE ON analytics.sellers, analytics.products, analytics.product_names, analytics.categories, analytics.category_names TO analytics_rw;
--rollback DROP TABLE analytics.category_names;
--rollback DROP TABLE analytics.categories;
--rollback DROP TABLE analytics.product_names;
--rollback DROP TABLE analytics.products;
--rollback DROP TABLE analytics.sellers;

--changeset claude:202612162200-3
--comment: The facts reports count (architecture doc, "Analytics"). Order and line facts come only from orders.OrderPlaced, which Orders publishes for every seller order, quote orders included; money is copied from the order's snapshot as the event carried it and never recalculated. A step's time (accepted_at ... closed_at) fills once, from the step's own event, and status follows the order's sequence numbers, so events may arrive in any order after the placing. Claim facts come from the claim's events, statement facts from Commission's settlement events (SettlementIssued lists the order lines a statement billed, which marks their statement_id), and their adjustments from SettlementIssued. reconciliation_runs keeps what the nightly check compared and every gap it found.
CREATE TABLE analytics.order_facts (
  order_id uuid PRIMARY KEY,
  number text NOT NULL,
  checkout_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  seller_is_platform boolean NOT NULL,
  payment_method text NOT NULL,
  region_code text NOT NULL,
  quote_id uuid,
  placed_at timestamptz NOT NULL,
  lines_total shared.money_amount NOT NULL,
  delivery_fee shared.money_amount NOT NULL,
  rounding_amount shared.money_amount NOT NULL,
  total_due shared.money_amount NOT NULL,
  commission_total shared.money_amount NOT NULL,
  line_count smallint NOT NULL,
  status text NOT NULL,
  status_sequence bigint NOT NULL,
  accepted_at timestamptz,
  rejected_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  delivery_failed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  closed_at timestamptz,
  CONSTRAINT order_facts_payment_method_check CHECK (payment_method IN ('cod', 'instapay')),
  CONSTRAINT order_facts_line_count_check CHECK (line_count >= 1),
  CONSTRAINT order_facts_cancelled_by_check CHECK (cancelled_by IN ('buyer', 'seller', 'staff', 'system')),
  CONSTRAINT order_facts_cancelled_check CHECK ((cancelled_at IS NULL) = (cancelled_by IS NULL))
);
CREATE INDEX order_facts_placed_at_idx ON analytics.order_facts (placed_at);
CREATE INDEX order_facts_seller_placed_at_idx ON analytics.order_facts (seller_id, placed_at);
CREATE INDEX order_facts_closed_at_idx ON analytics.order_facts (closed_at) WHERE closed_at IS NOT NULL;
CREATE INDEX order_facts_organization_placed_at_idx ON analytics.order_facts (organization_id, placed_at);
CREATE TABLE analytics.order_line_facts (
  order_line_id uuid PRIMARY KEY,
  order_id uuid NOT NULL,
  position smallint NOT NULL,
  offer_id uuid NOT NULL,
  quote_id uuid,
  product_id uuid NOT NULL,
  category_id uuid NOT NULL,
  quantity integer NOT NULL,
  list_unit_price shared.money_amount NOT NULL,
  unit_price shared.money_amount NOT NULL,
  line_total shared.money_amount NOT NULL,
  vat_percent shared.percent,
  commission_percent shared.percent NOT NULL,
  commission_amount shared.money_amount NOT NULL,
  statement_id uuid,
  CONSTRAINT order_line_facts_order_fkey FOREIGN KEY (order_id) REFERENCES analytics.order_facts (order_id) ON DELETE CASCADE,
  CONSTRAINT order_line_facts_quantity_check CHECK (quantity >= 1)
);
CREATE INDEX order_line_facts_order_idx ON analytics.order_line_facts (order_id);
CREATE INDEX order_line_facts_product_idx ON analytics.order_line_facts (product_id);
CREATE INDEX order_line_facts_statement_idx ON analytics.order_line_facts (statement_id) WHERE statement_id IS NOT NULL;
CREATE TABLE analytics.claim_facts (
  claim_id uuid PRIMARY KEY,
  number bigint NOT NULL,
  order_id uuid NOT NULL,
  order_line_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  seller_is_platform boolean NOT NULL,
  product_id uuid NOT NULL,
  kind text NOT NULL,
  quantity integer NOT NULL,
  opened_at timestamptz NOT NULL,
  first_answered_at timestamptz,
  resolution text,
  refund_amount shared.money_amount,
  disputed_at timestamptz,
  withdrawn_at timestamptz,
  closed_at timestamptz,
  decided_by text,
  status text NOT NULL,
  status_sequence bigint NOT NULL,
  CONSTRAINT claim_facts_kind_check CHECK (kind IN ('defective', 'expired')),
  CONSTRAINT claim_facts_quantity_check CHECK (quantity >= 1),
  CONSTRAINT claim_facts_resolution_check CHECK (resolution IN ('refund', 'replace', 'rejected')),
  CONSTRAINT claim_facts_decided_by_check CHECK (decided_by IN ('seller', 'staff'))
);
CREATE INDEX claim_facts_seller_opened_at_idx ON analytics.claim_facts (seller_id, opened_at);
CREATE TABLE analytics.statement_facts (
  statement_id uuid PRIMARY KEY,
  seller_id uuid NOT NULL,
  period_month date NOT NULL,
  line_count integer NOT NULL,
  sales_total shared.money_amount NOT NULL,
  commission_total shared.money_amount NOT NULL,
  adjustments_total shared.money_amount NOT NULL,
  vat_amount shared.money_amount NOT NULL,
  total_due shared.money_amount NOT NULL,
  due_date date NOT NULL,
  issued_at timestamptz NOT NULL,
  paid_total shared.money_amount NOT NULL,
  balance shared.money_amount NOT NULL,
  status text NOT NULL,
  overdue_at timestamptz,
  status_sequence bigint NOT NULL,
  CONSTRAINT statement_facts_period_month_check CHECK (extract(day FROM period_month) = 1),
  CONSTRAINT statement_facts_line_count_check CHECK (line_count >= 0),
  CONSTRAINT statement_facts_status_check CHECK (status IN ('open', 'settled'))
);
CREATE INDEX statement_facts_seller_month_idx ON analytics.statement_facts (seller_id, period_month);
CREATE TABLE analytics.statement_adjustment_facts (
  adjustment_id uuid PRIMARY KEY,
  statement_id uuid NOT NULL,
  kind text NOT NULL,
  amount shared.money_amount NOT NULL,
  claim_id uuid,
  CONSTRAINT statement_adjustment_facts_statement_fkey FOREIGN KEY (statement_id) REFERENCES analytics.statement_facts (statement_id) ON DELETE CASCADE,
  CONSTRAINT statement_adjustment_facts_kind_check CHECK (kind IN ('claim_refund', 'correction', 'carried_credit'))
);
CREATE INDEX statement_adjustment_facts_statement_idx ON analytics.statement_adjustment_facts (statement_id);
CREATE TABLE analytics.reconciliation_runs (
  run_id uuid PRIMARY KEY DEFAULT uuidv7(),
  check_kind text NOT NULL,
  period text NOT NULL,
  checked integer NOT NULL,
  gaps jsonb NOT NULL,
  ran_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reconciliation_runs_check_kind_check CHECK (check_kind IN ('placed_orders', 'closed_orders', 'statements')),
  CONSTRAINT reconciliation_runs_period_check CHECK (period ~ '^\d{4}-\d{2}(-\d{2})?$'),
  CONSTRAINT reconciliation_runs_checked_check CHECK (checked >= 0),
  CONSTRAINT reconciliation_runs_gaps_check CHECK (jsonb_typeof(gaps) = 'array')
);
CREATE INDEX reconciliation_runs_check_kind_ran_at_idx ON analytics.reconciliation_runs (check_kind, ran_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON analytics.order_facts, analytics.order_line_facts, analytics.claim_facts, analytics.statement_facts, analytics.statement_adjustment_facts TO analytics_rw;
GRANT SELECT, INSERT ON analytics.reconciliation_runs TO analytics_rw;
--rollback DROP TABLE analytics.reconciliation_runs;
--rollback DROP TABLE analytics.statement_adjustment_facts;
--rollback DROP TABLE analytics.statement_facts;
--rollback DROP TABLE analytics.claim_facts;
--rollback DROP TABLE analytics.order_line_facts;
--rollback DROP TABLE analytics.order_facts;

--changeset claude:202612162200-4
--comment: The metrics (architecture doc, "Analytics": SQL views define each metric once; days and months are Africa/Cairo dates; view columns are only ever added). GMV sums the lines of placed orders without delivery fees, whatever became of the order; net sales sums the lines of closed orders on the day they closed, and closed_commission their stored commission; commission earned in a month adds that month's statement adjustments (claim refunds and corrections, not carried credit, which only moves money between statements) to the closed commission. Average order value is GMV over orders placed. Retention and the reorder rate count organizations, since a clinic orders through several accounts. Metabase and the store report pages read only these views. No view reads another view, so each can change alone and Liquibase's drop-all (db.js reset) can drop them in any order.
CREATE VIEW analytics.seller_daily AS
SELECT day, seller_id,
       sum(orders)::integer AS orders,
       sum(gmv)::shared.money_amount AS gmv,
       sum(closed_orders)::integer AS closed_orders,
       sum(net_sales)::shared.money_amount AS net_sales,
       sum(closed_commission)::shared.money_amount AS closed_commission
FROM (
  SELECT (placed_at AT TIME ZONE 'Africa/Cairo')::date AS day, seller_id,
         1 AS orders, lines_total AS gmv, 0 AS closed_orders, 0 AS net_sales, 0 AS closed_commission
  FROM analytics.order_facts
  UNION ALL
  SELECT (closed_at AT TIME ZONE 'Africa/Cairo')::date, seller_id,
         0, 0, 1, lines_total, commission_total
  FROM analytics.order_facts
  WHERE closed_at IS NOT NULL
) steps
GROUP BY day, seller_id;
CREATE VIEW analytics.platform_daily AS
SELECT day,
       sum(orders)::integer AS orders,
       sum(gmv)::shared.money_amount AS gmv,
       (CASE WHEN sum(orders) > 0 THEN round(sum(gmv) / sum(orders), 2) END)::shared.money_amount AS average_order_value,
       count(DISTINCT organization_id) FILTER (WHERE orders = 1)::integer AS buyers,
       count(DISTINCT seller_id) FILTER (WHERE orders = 1)::integer AS sellers,
       sum(closed_orders)::integer AS closed_orders,
       sum(net_sales)::shared.money_amount AS net_sales,
       sum(closed_commission)::shared.money_amount AS closed_commission
FROM (
  SELECT (placed_at AT TIME ZONE 'Africa/Cairo')::date AS day, seller_id, organization_id,
         1 AS orders, lines_total AS gmv, 0 AS closed_orders, 0 AS net_sales, 0 AS closed_commission
  FROM analytics.order_facts
  UNION ALL
  SELECT (closed_at AT TIME ZONE 'Africa/Cairo')::date, seller_id, organization_id,
         0, 0, 1, lines_total, commission_total
  FROM analytics.order_facts
  WHERE closed_at IS NOT NULL
) steps
GROUP BY day;
CREATE VIEW analytics.commission_monthly AS
SELECT month, seller_id,
       sum(closed_commission)::shared.money_amount AS closed_commission,
       sum(adjustments)::shared.money_amount AS adjustments,
       sum(closed_commission + adjustments)::shared.money_amount AS commission_earned
FROM (
  SELECT date_trunc('month', closed_at AT TIME ZONE 'Africa/Cairo')::date AS month, seller_id,
         commission_total AS closed_commission, 0 AS adjustments
  FROM analytics.order_facts
  WHERE closed_at IS NOT NULL
  UNION ALL
  SELECT statement.period_month, statement.seller_id, 0, adjustment.amount
  FROM analytics.statement_adjustment_facts adjustment
  JOIN analytics.statement_facts statement ON statement.statement_id = adjustment.statement_id
  WHERE adjustment.kind <> 'carried_credit'
) amounts
GROUP BY month, seller_id;
CREATE VIEW analytics.settlements AS
SELECT statement_id, seller_id, period_month AS month, line_count, sales_total, commission_total,
       adjustments_total, vat_amount, total_due, paid_total, balance, status, due_date, issued_at,
       overdue_at, (status = 'open' AND overdue_at IS NOT NULL) AS overdue
FROM analytics.statement_facts;
CREATE VIEW analytics.product_sales_daily AS
SELECT (placed.placed_at AT TIME ZONE 'Africa/Cairo')::date AS day, placed.seller_id,
       line.product_id, line.category_id,
       count(DISTINCT placed.order_id)::integer AS orders,
       sum(line.quantity)::integer AS quantity,
       sum(line.line_total)::shared.money_amount AS gmv
FROM analytics.order_line_facts line
JOIN analytics.order_facts placed ON placed.order_id = line.order_id
GROUP BY 1, 2, 3, 4;
CREATE VIEW analytics.region_sales_daily AS
SELECT (placed_at AT TIME ZONE 'Africa/Cairo')::date AS day, region_code,
       count(*)::integer AS orders,
       sum(lines_total)::shared.money_amount AS gmv,
       count(DISTINCT organization_id)::integer AS buyers
FROM analytics.order_facts
GROUP BY 1, 2;
CREATE VIEW analytics.order_outcomes_daily AS
SELECT (placed_at AT TIME ZONE 'Africa/Cairo')::date AS day, seller_id,
       count(*)::integer AS orders,
       count(accepted_at)::integer AS accepted,
       count(rejected_at)::integer AS rejected,
       count(cancelled_at)::integer AS cancelled,
       (count(*) FILTER (WHERE cancelled_by = 'buyer'))::integer AS cancelled_by_buyer,
       (count(*) FILTER (WHERE cancelled_by = 'seller'))::integer AS cancelled_by_seller,
       (count(*) FILTER (WHERE cancelled_by = 'staff'))::integer AS cancelled_by_staff,
       count(shipped_at)::integer AS shipped,
       count(delivered_at)::integer AS delivered,
       count(delivery_failed_at)::integer AS delivery_failed,
       coalesce(round(sum(extract(epoch FROM accepted_at - placed_at)) / 60), 0)::integer AS acceptance_minutes,
       round(avg(extract(epoch FROM accepted_at - placed_at)) / 60)::integer AS average_acceptance_minutes
FROM analytics.order_facts
GROUP BY 1, 2;
CREATE VIEW analytics.claims_daily AS
SELECT (opened_at AT TIME ZONE 'Africa/Cairo')::date AS day, seller_id, kind,
       count(*)::integer AS claims,
       sum(quantity)::integer AS packs,
       count(first_answered_at)::integer AS answered,
       (count(*) FILTER (WHERE resolution = 'refund'))::integer AS refunds,
       (count(*) FILTER (WHERE resolution = 'replace'))::integer AS replacements,
       (count(*) FILTER (WHERE resolution = 'rejected'))::integer AS rejections,
       count(disputed_at)::integer AS disputed,
       count(withdrawn_at)::integer AS withdrawn,
       (count(*) FILTER (WHERE decided_by = 'staff'))::integer AS decided_by_staff,
       coalesce(sum(refund_amount) FILTER (WHERE closed_at IS NOT NULL AND resolution = 'refund'), 0)::shared.money_amount AS refunded
FROM analytics.claim_facts
GROUP BY 1, 2, 3;
CREATE VIEW analytics.buyer_months AS
SELECT organization_id,
       date_trunc('month', placed_at AT TIME ZONE 'Africa/Cairo')::date AS month,
       count(*)::integer AS orders,
       sum(lines_total)::shared.money_amount AS gmv
FROM analytics.order_facts
GROUP BY 1, 2;
CREATE VIEW analytics.buyer_retention AS
WITH months AS (
  SELECT organization_id,
         date_trunc('month', placed_at AT TIME ZONE 'Africa/Cairo')::date AS month,
         count(*) AS orders,
         sum(lines_total) AS gmv
  FROM analytics.order_facts
  GROUP BY 1, 2
), firsts AS (
  SELECT organization_id, min(month) AS first_month
  FROM months
  GROUP BY organization_id
)
SELECT months.organization_id, firsts.first_month, months.month,
       ((extract(year FROM months.month) - extract(year FROM firsts.first_month)) * 12
         + extract(month FROM months.month) - extract(month FROM firsts.first_month))::integer AS months_since_first,
       months.orders::integer AS orders,
       months.gmv::shared.money_amount AS gmv
FROM months
JOIN firsts ON firsts.organization_id = months.organization_id;
CREATE VIEW analytics.reorder_rate_monthly AS
WITH months AS (
  SELECT DISTINCT organization_id,
         date_trunc('month', placed_at AT TIME ZONE 'Africa/Cairo')::date AS month
  FROM analytics.order_facts
), firsts AS (
  SELECT organization_id, min(month) AS first_month
  FROM months
  GROUP BY organization_id
)
SELECT months.month,
       count(*)::integer AS buyers,
       (count(*) FILTER (WHERE months.month > firsts.first_month))::integer AS returning_buyers,
       round(100.0 * count(*) FILTER (WHERE months.month > firsts.first_month) / count(*), 2)::shared.percent AS reorder_percent
FROM months
JOIN firsts ON firsts.organization_id = months.organization_id
GROUP BY months.month;
GRANT SELECT ON analytics.seller_daily, analytics.platform_daily, analytics.commission_monthly, analytics.settlements, analytics.product_sales_daily, analytics.region_sales_daily, analytics.order_outcomes_daily, analytics.claims_daily, analytics.buyer_months, analytics.buyer_retention, analytics.reorder_rate_monthly TO analytics_rw;
--rollback DROP VIEW analytics.reorder_rate_monthly;
--rollback DROP VIEW analytics.buyer_retention;
--rollback DROP VIEW analytics.buyer_months;
--rollback DROP VIEW analytics.claims_daily;
--rollback DROP VIEW analytics.order_outcomes_daily;
--rollback DROP VIEW analytics.region_sales_daily;
--rollback DROP VIEW analytics.product_sales_daily;
--rollback DROP VIEW analytics.settlements;
--rollback DROP VIEW analytics.commission_monthly;
--rollback DROP VIEW analytics.platform_daily;
--rollback DROP VIEW analytics.seller_daily;
