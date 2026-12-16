--liquibase formatted sql logicalFilePath:quotes/202612161400_quotes.sql

--changeset claude:202612161400-1
--comment: Requests for quote (spec, "B2B features": "buyer asks one or more sellers for a price on a large quantity"; architecture doc, "Core tables": quote_requests): what a member of a buyer's organization asks, for one of its addresses, from up to five stores. The number is what people quote on the phone (from 1001, like checkout numbers). The organization's name and the address's governorate are copied when it is made: the stores read the name, and every quote prices delivery to that governorate. A request is open while a quote on it waits for the store or for the buyer, and closes once none does; answer_by is when the stores' chance to answer ends. The app changes only status, closed_at, version and updated_at.
CREATE SEQUENCE quotes.request_numbers_seq AS bigint START WITH 1001;
CREATE TABLE quotes.quote_requests (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  number bigint NOT NULL DEFAULT nextval('quotes.request_numbers_seq'),
  organization_id uuid NOT NULL,
  organization_name text NOT NULL,
  requested_by uuid NOT NULL,
  address_id uuid NOT NULL,
  region_code text NOT NULL,
  note text,
  note_language_code text,
  status text NOT NULL DEFAULT 'open',
  answer_by timestamptz NOT NULL,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quote_requests_number_key UNIQUE (number),
  CONSTRAINT quote_requests_status_check CHECK (status IN ('open', 'closed')),
  CONSTRAINT quote_requests_closed_check CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
  CONSTRAINT quote_requests_organization_name_check CHECK (char_length(organization_name) BETWEEN 1 AND 200),
  CONSTRAINT quote_requests_note_check CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000),
  CONSTRAINT quote_requests_note_language_check CHECK ((note IS NULL) = (note_language_code IS NULL)),
  CONSTRAINT quote_requests_note_language_code_check CHECK (note_language_code IS NULL OR note_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT quote_requests_answer_by_check CHECK (answer_by > created_at),
  CONSTRAINT quote_requests_version_check CHECK (version >= 1)
);
CREATE INDEX quote_requests_organization_idx ON quotes.quote_requests (organization_id, id);
CREATE INDEX quote_requests_status_idx ON quotes.quote_requests (status, id);
GRANT SELECT, INSERT, UPDATE (status, closed_at, version, updated_at) ON quotes.quote_requests TO quotes_rw;
GRANT USAGE ON SEQUENCE quotes.request_numbers_seq TO quotes_rw;
--rollback DROP TABLE quotes.quote_requests;
--rollback DROP SEQUENCE quotes.request_numbers_seq;

--changeset claude:202612161400-2
--comment: The products a request asks a price for (architecture doc: request_items, product_id required), up to twenty, each once, with the number of packs wanted. Append-only: a different list is a new request.
CREATE TABLE quotes.request_items (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  request_id uuid NOT NULL REFERENCES quotes.quote_requests (id),
  position smallint NOT NULL,
  product_id uuid NOT NULL,
  quantity integer NOT NULL,
  CONSTRAINT request_items_position_key UNIQUE (request_id, position),
  CONSTRAINT request_items_product_key UNIQUE (request_id, product_id),
  CONSTRAINT request_items_position_check CHECK (position BETWEEN 1 AND 20),
  CONSTRAINT request_items_quantity_check CHECK (quantity BETWEEN 1 AND 100000)
);
GRANT SELECT, INSERT ON quotes.request_items TO quotes_rw;
--rollback DROP TABLE quotes.request_items;

--changeset claude:202612161400-3
--comment: One quote per store asked (architecture doc: quotes): requested until the store answers, then submitted (with the prices, a delivery fee and a time it is valid until) or declined; a submitted quote can be sent again with new prices (revision counts the answers, whose lines all stay), withdrawn by the store, accepted by the buyer (order_id is the order it became) or rejected, and it expires when the store did not answer by the request's answer_by or the buyer did not accept it by valid_until. cancelled when the buyer closed the request or accepted another store's quote (cancelled_because). closed_at and closed_by say when it stopped waiting and who stopped it (null for the system); reason is the store's words for a decline or the buyer's for a rejection. organization_id is the request's, copied for the buyer's reads; seller_name is the store name the buyer saw. The app changes only the status columns, and version moves with each step (the sequence of the quote's events).
CREATE TABLE quotes.quotes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  request_id uuid NOT NULL REFERENCES quotes.quote_requests (id),
  organization_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  seller_name text NOT NULL,
  status text NOT NULL DEFAULT 'requested',
  revision smallint NOT NULL DEFAULT 0,
  valid_until timestamptz,
  delivery_fee shared.money_amount,
  seller_note text,
  seller_note_language_code text,
  submitted_at timestamptz,
  submitted_by uuid,
  closed_at timestamptz,
  closed_by uuid,
  reason text,
  cancelled_because text,
  order_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotes_request_seller_key UNIQUE (request_id, seller_id),
  CONSTRAINT quotes_order_key UNIQUE (order_id),
  CONSTRAINT quotes_status_check CHECK (status IN ('requested', 'submitted', 'declined', 'withdrawn', 'accepted', 'rejected', 'expired', 'cancelled')),
  CONSTRAINT quotes_seller_name_check CHECK (char_length(seller_name) BETWEEN 1 AND 200),
  CONSTRAINT quotes_revision_check CHECK (revision >= 0),
  CONSTRAINT quotes_answer_check CHECK ((revision = 0) = (submitted_at IS NULL) AND (revision = 0) = (submitted_by IS NULL) AND (revision = 0) = (valid_until IS NULL) AND (revision = 0) = (delivery_fee IS NULL)),
  CONSTRAINT quotes_answered_status_check CHECK (status NOT IN ('submitted', 'withdrawn', 'accepted', 'rejected') OR revision >= 1),
  CONSTRAINT quotes_declined_status_check CHECK (status <> 'declined' OR revision = 0),
  CONSTRAINT quotes_delivery_fee_check CHECK (delivery_fee >= 0 AND delivery_fee = round(delivery_fee, 2)),
  CONSTRAINT quotes_seller_note_check CHECK (seller_note IS NULL OR char_length(seller_note) BETWEEN 1 AND 1000),
  CONSTRAINT quotes_seller_note_language_check CHECK ((seller_note IS NULL) = (seller_note_language_code IS NULL)),
  CONSTRAINT quotes_seller_note_language_code_check CHECK (seller_note_language_code IS NULL OR seller_note_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT quotes_closed_check CHECK ((status IN ('requested', 'submitted')) = (closed_at IS NULL)),
  CONSTRAINT quotes_closed_by_check CHECK (closed_by IS NULL OR closed_at IS NOT NULL),
  CONSTRAINT quotes_reason_check CHECK (reason IS NULL OR (status IN ('declined', 'rejected') AND char_length(reason) BETWEEN 1 AND 500)),
  CONSTRAINT quotes_cancelled_check CHECK ((status = 'cancelled') = (cancelled_because IS NOT NULL)),
  CONSTRAINT quotes_cancelled_because_check CHECK (cancelled_because IN ('request_cancelled', 'another_quote_accepted')),
  CONSTRAINT quotes_order_check CHECK ((status = 'accepted') = (order_id IS NOT NULL)),
  CONSTRAINT quotes_version_check CHECK (version >= 1)
);
CREATE INDEX quotes_seller_idx ON quotes.quotes (seller_id, id);
CREATE INDEX quotes_organization_idx ON quotes.quotes (organization_id, id);
CREATE INDEX quotes_request_idx ON quotes.quotes (request_id);
CREATE INDEX quotes_submitted_valid_until_idx ON quotes.quotes (valid_until) WHERE status = 'submitted';
CREATE INDEX quotes_requested_idx ON quotes.quotes (request_id) WHERE status = 'requested';
GRANT SELECT, INSERT, UPDATE (status, revision, valid_until, delivery_fee, seller_note, seller_note_language_code, submitted_at, submitted_by, closed_at, closed_by, reason, cancelled_because, order_id, version, updated_at) ON quotes.quotes TO quotes_rw;
--rollback DROP TABLE quotes.quotes;

--changeset claude:202612161400-4
--comment: A quote's prices (architecture doc: quote_lines, which name an offer so quote orders reserve stock): for each item the store prices, the store's own offer on the product, the packs it quotes and the price per pack, next to the offer's price for that many packs when it was quoted (never above it, so a quote is never dearer than the store's own page). Each answer adds its lines under the quote's new revision; the lines of every earlier answer stay. Append-only.
CREATE TABLE quotes.quote_lines (
  quote_id uuid NOT NULL REFERENCES quotes.quotes (id),
  revision smallint NOT NULL,
  request_item_id uuid NOT NULL REFERENCES quotes.request_items (id),
  position smallint NOT NULL,
  offer_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity integer NOT NULL,
  unit_price shared.money_amount NOT NULL,
  list_unit_price shared.money_amount NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quote_lines_pkey PRIMARY KEY (quote_id, revision, request_item_id),
  CONSTRAINT quote_lines_position_key UNIQUE (quote_id, revision, position),
  CONSTRAINT quote_lines_revision_check CHECK (revision >= 1),
  CONSTRAINT quote_lines_position_check CHECK (position BETWEEN 1 AND 20),
  CONSTRAINT quote_lines_quantity_check CHECK (quantity BETWEEN 1 AND 100000),
  CONSTRAINT quote_lines_prices_check CHECK (unit_price > 0 AND unit_price = round(unit_price, 2) AND unit_price <= list_unit_price)
);
GRANT SELECT, INSERT ON quotes.quote_lines TO quotes_rw;
--rollback DROP TABLE quotes.quote_lines;

--changeset claude:202612161400-5
--comment: Idempotency keys for the quote operations a retry must not repeat (architecture doc, "Error handling": Idempotency-Key is required on quote acceptance). Same shape as every module's: the response is kept 24 hours and replayed for the same request, and the shared cleanup job deletes older rows.
CREATE TABLE quotes.idempotency_keys (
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
CREATE INDEX idempotency_keys_created_idx ON quotes.idempotency_keys (created_at);
GRANT SELECT, INSERT, DELETE ON quotes.idempotency_keys TO quotes_rw;
--rollback DROP TABLE quotes.idempotency_keys;
