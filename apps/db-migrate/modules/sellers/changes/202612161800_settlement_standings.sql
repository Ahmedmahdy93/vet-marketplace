--liquibase formatted sql logicalFilePath:sellers/202612161800_settlement_standings.sql

--changeset claude:202612161800-1
--comment: The copy of each seller's settlement standing that Commission publishes with commission.SettlementOverdue and commission.SettlementPaymentRecorded (architecture doc, "Monthly settlement": Sellers suspends a store with an overdue statement, with source settlement, and reinstates it once none is overdue). Applied only when its sequence number is higher than the one held (the sequence rule), so events that arrive out of order never undo a newer standing. Suspensions and reinstatements happen only when the standing changes, so a staff decision in between stands until the next change.
CREATE TABLE sellers.settlement_standings (
  seller_id uuid PRIMARY KEY REFERENCES sellers.sellers (id),
  overdue_count integer NOT NULL,
  sequence_number integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settlement_standings_overdue_count_check CHECK (overdue_count >= 0),
  CONSTRAINT settlement_standings_sequence_number_check CHECK (sequence_number >= 1)
);
GRANT SELECT, INSERT, UPDATE (overdue_count, sequence_number, updated_at) ON sellers.settlement_standings TO sellers_rw;
--rollback DROP TABLE sellers.settlement_standings;
