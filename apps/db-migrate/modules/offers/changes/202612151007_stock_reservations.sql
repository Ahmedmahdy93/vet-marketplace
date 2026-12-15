--liquibase formatted sql logicalFilePath:offers/202612151007_stock_reservations.sql

--changeset claude:202612151007-1
--comment: Stock reservations (architecture doc, "Stock"): checkout raises stock_levels.reserved in offer_id order, only WHERE on_hand - reserved >= quantity, and inserts one held row per order line. OrderShipped commits the order's held rows (on_hand and reserved drop, so on_hand matches the shelf), OrderRejected and OrderCancelled release them (reserved drops), OrderDeliveryFailed returns the committed rows (on_hand rises). Each step moves a row only from its expected status and changes the counters only for the rows it moved, so a repeated event changes nothing. A nightly job compares reserved with the held rows.
CREATE TABLE offers.stock_reservations (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  offer_id uuid NOT NULL REFERENCES offers.offers (id),
  order_id uuid NOT NULL,
  order_line_id uuid NOT NULL,
  quantity integer NOT NULL,
  status text NOT NULL DEFAULT 'held',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_reservations_order_line_key UNIQUE (order_line_id),
  CONSTRAINT stock_reservations_quantity_check CHECK (quantity >= 1),
  CONSTRAINT stock_reservations_status_check CHECK (status IN ('held', 'committed', 'released', 'returned'))
);
CREATE INDEX stock_reservations_order_idx ON offers.stock_reservations (order_id);
CREATE INDEX stock_reservations_offer_held_idx ON offers.stock_reservations (offer_id) WHERE status = 'held';
GRANT SELECT, INSERT, UPDATE (status, updated_at) ON offers.stock_reservations TO offers_rw;
--rollback DROP TABLE offers.stock_reservations;
