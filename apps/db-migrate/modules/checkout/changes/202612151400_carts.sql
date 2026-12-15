--liquibase formatted sql logicalFilePath:checkout/202612151400_carts.sql

--changeset claude:202612151400-1
--comment: Carts (architecture doc, "Cart and Checkout"): one open cart per person and organization, so two members of a clinic each fill their own. address_id is the delivery address the buyer picked, one of the organization's addresses read through Organizations, so the cart can show delivery fees and what each seller delivers there. A cart is checked out once: status moves from open to checked_out with the checkout's id and never back, and the next add opens a new cart.
CREATE TABLE checkout.carts (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  address_id uuid,
  status text NOT NULL DEFAULT 'open',
  checkout_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  checked_out_at timestamptz,
  CONSTRAINT carts_status_check CHECK (status IN ('open', 'checked_out')),
  CONSTRAINT carts_checked_out_check CHECK ((status = 'open') = (checkout_id IS NULL AND checked_out_at IS NULL))
);
CREATE UNIQUE INDEX carts_open_key ON checkout.carts (organization_id, user_id) WHERE status = 'open';
CREATE INDEX carts_user_idx ON checkout.carts (user_id);
GRANT SELECT, INSERT, UPDATE (address_id, status, checkout_id, updated_at, checked_out_at) ON checkout.carts TO checkout_rw;
--rollback DROP TABLE checkout.carts;

--changeset claude:202612151400-2
--comment: Cart lines, one per offer (adding the offer again raises the quantity). product_id and seller_id are copied from the offer when it is added, so the cart groups by seller even when an offer is gone. unit_price is the price of one pack the buyer last saw for this quantity, after price tiers: checkout refuses the cart while the current price differs (checkout.price_changed) until the buyer confirms the new one.
CREATE TABLE checkout.cart_items (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  cart_id uuid NOT NULL REFERENCES checkout.carts (id),
  offer_id uuid NOT NULL,
  product_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  quantity integer NOT NULL,
  unit_price shared.money_amount NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cart_items_cart_offer_key UNIQUE (cart_id, offer_id),
  CONSTRAINT cart_items_quantity_check CHECK (quantity BETWEEN 1 AND 1000000),
  CONSTRAINT cart_items_unit_price_check CHECK (unit_price > 0)
);
GRANT SELECT, INSERT, UPDATE (quantity, unit_price, updated_at), DELETE ON checkout.cart_items TO checkout_rw;
--rollback DROP TABLE checkout.cart_items;

--changeset claude:202612151400-3
--comment: Checkouts: one row per completed checkout, written in the transaction that placed its orders (one per seller), held the stock and closed the cart. number is the checkout number every order number starts with (1042 for 1042-1 and 1042-2). Rows are inserted once and never changed.
CREATE TABLE checkout.checkouts (
  id uuid PRIMARY KEY,
  cart_id uuid NOT NULL REFERENCES checkout.carts (id),
  organization_id uuid NOT NULL,
  placed_by uuid NOT NULL,
  number bigint NOT NULL,
  order_count smallint NOT NULL,
  total_due shared.money_amount NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT checkouts_cart_key UNIQUE (cart_id),
  CONSTRAINT checkouts_number_key UNIQUE (number),
  CONSTRAINT checkouts_order_count_check CHECK (order_count >= 1),
  CONSTRAINT checkouts_total_due_check CHECK (total_due >= 0)
);
CREATE INDEX checkouts_organization_idx ON checkout.checkouts (organization_id, id);
ALTER TABLE checkout.carts ADD CONSTRAINT carts_checkout_fkey FOREIGN KEY (checkout_id) REFERENCES checkout.checkouts (id);
GRANT SELECT, INSERT ON checkout.checkouts TO checkout_rw;
--rollback ALTER TABLE checkout.carts DROP CONSTRAINT carts_checkout_fkey;
--rollback DROP TABLE checkout.checkouts;

--changeset claude:202612151400-4
--comment: Idempotency keys of the checkout module (architecture doc, "Idempotency"): one row per caller, operation and key, saved in the transaction of the request it answers, so a failed attempt saves nothing. request_hash is the SHA-256 of the canonical request (path ids and body): the same key with the same request replays the saved response, with another request it gets 422 common.idempotency_key_reused. response_body is json, not jsonb, so a replay sends the same bytes. The daily job deletes rows older than 24 hours.
CREATE TABLE checkout.idempotency_keys (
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
CREATE INDEX idempotency_keys_created_idx ON checkout.idempotency_keys (created_at);
GRANT SELECT, INSERT, DELETE ON checkout.idempotency_keys TO checkout_rw;
--rollback DROP TABLE checkout.idempotency_keys;
