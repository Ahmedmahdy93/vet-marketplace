--liquibase formatted sql logicalFilePath:orders/202612151600_lifecycle.sql

--changeset claude:202612151600-1
--comment: Each line keeps the lead time its offer promised when the order was placed (the days the seller needs before shipping), so the orders desk can tell an order that is late to ship from one that is not due yet (spec, "Orders desk": flags for orders not shipped on time). Like every snapshot column it is written once.
ALTER TABLE orders.order_lines
  ADD COLUMN lead_time_days integer NOT NULL DEFAULT 0
  CONSTRAINT order_lines_lead_time_days_check CHECK (lead_time_days >= 0);
--rollback ALTER TABLE orders.order_lines DROP COLUMN lead_time_days;

--changeset claude:202612151600-2
--comment: Shipments (architecture doc, "Core tables": Orders owns the shipments; spec, "Future releases": a shipment record with the courier's name and tracking number prepares the courier integrations). One per order, written in the transaction that marks it shipped; both details are optional because a seller that delivers itself has no courier. Append-only for the app.
CREATE TABLE orders.shipments (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  order_id uuid NOT NULL REFERENCES orders.orders (id),
  courier_name text,
  tracking_number text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shipments_order_key UNIQUE (order_id),
  CONSTRAINT shipments_courier_name_check CHECK (courier_name IS NULL OR length(courier_name) BETWEEN 1 AND 100),
  CONSTRAINT shipments_tracking_number_check CHECK (tracking_number IS NULL OR tracking_number ~ '^[!-~]([ -~]{0,98}[!-~])?$')
);
GRANT SELECT, INSERT ON orders.shipments TO orders_rw;
--rollback DROP TABLE orders.shipments;

--changeset claude:202612151600-3
--comment: Late orders (architecture doc, "Order lifecycle": a scheduled job flags orders that sit too long in one state; spec, "Orders desk"). A row says an order passed a deadline: not_accepted while it waited for the seller longer than the settings allow, not_shipped once its lead time passed without a shipment. At most one row per order and kind, so the job's reminder goes out once; a flag stays as history and counts as open only while the order is still in the state it was raised for. Append-only for the app.
CREATE TABLE orders.overdue_flags (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  order_id uuid NOT NULL REFERENCES orders.orders (id),
  kind text NOT NULL,
  due_at timestamptz NOT NULL,
  raised_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT overdue_flags_order_kind_key UNIQUE (order_id, kind),
  CONSTRAINT overdue_flags_kind_check CHECK (kind IN ('not_accepted', 'not_shipped')),
  CONSTRAINT overdue_flags_raised_check CHECK (raised_at >= due_at)
);
GRANT SELECT, INSERT ON orders.overdue_flags TO orders_rw;
--rollback DROP TABLE orders.overdue_flags;
