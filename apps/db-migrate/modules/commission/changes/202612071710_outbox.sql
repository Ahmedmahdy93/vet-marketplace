--liquibase formatted sql logicalFilePath:commission/202612071710_outbox.sql

--changeset claude:202612071710-1
--comment: Transactional outbox and consumer inbox for the commission module (see Modules and boundaries). Events are written in the same transaction as the change; the relay sets published_at. processed_events makes redelivery a no-op.
CREATE TABLE commission.outbox_events (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  event_type text NOT NULL,
  schema_version smallint NOT NULL DEFAULT 1,
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  sequence_number bigint NOT NULL,
  payload jsonb NOT NULL,
  actor jsonb,
  request_context jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT outbox_events_aggregate_sequence_key UNIQUE (aggregate_type, aggregate_id, sequence_number)
);
CREATE INDEX outbox_events_unpublished_idx ON commission.outbox_events (occurred_at) WHERE published_at IS NULL;
CREATE TABLE commission.processed_events (
  event_id uuid NOT NULL,
  consumer text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT processed_events_pkey PRIMARY KEY (event_id, consumer)
);
-- Append-only for the app: rows are never updated or deleted, except the relay marking published_at.
GRANT SELECT, INSERT, UPDATE (published_at) ON commission.outbox_events TO commission_rw;
GRANT SELECT, INSERT ON commission.processed_events TO commission_rw;
--rollback DROP TABLE commission.processed_events;
--rollback DROP TABLE commission.outbox_events;
