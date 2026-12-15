--liquibase formatted sql logicalFilePath:offers/202612151000_stock_receipts.sql

--changeset claude:202612151000-1
--comment: Receipts of the platform's own stock (architecture doc, "Stock": own-stock receipts raise on_hand and update the weighted average_cost). One row per delivery into an offer of the platform's store: how many packs came, what each cost, the supplier's reference, the day they came, and the count and average cost right after, so the history explains every level. A receipt for a marketplace seller's offer is refused (409 offers.not_own_stock): sellers count their own shelves. Append-only: the app inserts and reads, never changes or deletes a row. recorded_by is the staff member's user id, as the audit log records it.
CREATE TABLE offers.stock_receipts (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  offer_id uuid NOT NULL REFERENCES offers.offers (id),
  quantity integer NOT NULL,
  unit_cost shared.money_amount NOT NULL,
  reference text,
  received_on date NOT NULL DEFAULT CURRENT_DATE,
  on_hand_after integer NOT NULL,
  average_cost_after shared.money_amount NOT NULL,
  recorded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_receipts_quantity_check CHECK (quantity >= 1),
  CONSTRAINT stock_receipts_unit_cost_check CHECK (unit_cost >= 0),
  CONSTRAINT stock_receipts_reference_check CHECK (reference IS NULL OR length(reference) BETWEEN 1 AND 120),
  CONSTRAINT stock_receipts_on_hand_after_check CHECK (on_hand_after >= 1),
  CONSTRAINT stock_receipts_average_cost_after_check CHECK (average_cost_after >= 0)
);
CREATE INDEX stock_receipts_offer_idx ON offers.stock_receipts (offer_id, id);
CREATE INDEX stock_receipts_received_on_idx ON offers.stock_receipts (received_on, id);
GRANT SELECT, INSERT ON offers.stock_receipts TO offers_rw;
--rollback DROP TABLE offers.stock_receipts;
