--liquibase formatted sql logicalFilePath:orders/202612151007_orders.sql

--changeset claude:202612151007-1
--comment: The order status domain (architecture doc, "Core tables": status uses the module's DOMAIN order_status). An order moves placed, accepted, shipped, delivered, closed, or ends rejected, cancelled or delivery_failed; only the module's commands move it (Phase 7 PR 4).
CREATE DOMAIN orders.order_status AS text
  CONSTRAINT order_status_check CHECK (VALUE IN ('placed', 'accepted', 'rejected', 'shipped', 'delivered', 'delivery_failed', 'cancelled', 'closed'));
GRANT USAGE ON DOMAIN orders.order_status TO orders_rw;
--rollback DROP DOMAIN orders.order_status;

--changeset claude:202612151007-2
--comment: Checkout numbers (implementation plan, open product questions: the order number is "the checkout number plus a seller suffix"): one number per checkout, taken when its first order is placed, so a buyer who bought from two sellers at once reads 1042-1 and 1042-2. The sequence starts at 1001 so the shortest number has four digits. Rows are inserted once and never changed.
CREATE SEQUENCE orders.checkout_numbers_seq AS bigint START WITH 1001;
CREATE TABLE orders.checkout_numbers (
  checkout_id uuid PRIMARY KEY,
  number bigint NOT NULL DEFAULT nextval('orders.checkout_numbers_seq'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT checkout_numbers_number_key UNIQUE (number)
);
GRANT SELECT, INSERT ON orders.checkout_numbers TO orders_rw;
GRANT USAGE ON SEQUENCE orders.checkout_numbers_seq TO orders_rw;
--rollback DROP TABLE orders.checkout_numbers;
--rollback DROP SEQUENCE orders.checkout_numbers_seq;

--changeset claude:202612151007-3
--comment: Orders (architecture doc, "Core tables" and "Order line snapshot"): one order per seller of a checkout, with every value frozen when it was placed. The order copies the buyer's and the store's names, both tax numbers and the ship-to address, so an invoice reads the same years later, and points at no other schema. rounding_amount is the signed difference that makes the total due whole piastres (zero while prices have two decimals and VAT is not itemized). version is the optimistic lock of the status commands; the payment state lives in Payments. The app changes only the status, the version and updated_at.
CREATE TABLE orders.orders (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  number text NOT NULL,
  checkout_id uuid NOT NULL,
  checkout_position smallint NOT NULL,
  organization_id uuid NOT NULL,
  organization_name text NOT NULL,
  seller_id uuid NOT NULL,
  seller_name text NOT NULL,
  seller_is_platform boolean NOT NULL DEFAULT false,
  status orders.order_status NOT NULL DEFAULT 'placed',
  payment_method text NOT NULL,
  delivery_fee shared.money_amount NOT NULL DEFAULT 0,
  rounding_amount shared.money_amount NOT NULL DEFAULT 0,
  ship_to_region_code text NOT NULL,
  ship_to_city text NOT NULL,
  ship_to_address_line text NOT NULL,
  ship_to_contact_name text NOT NULL,
  ship_to_phone text NOT NULL,
  seller_tax_number text,
  buyer_tax_number text,
  placed_by uuid NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_number_key UNIQUE (number),
  CONSTRAINT orders_checkout_position_key UNIQUE (checkout_id, checkout_position),
  CONSTRAINT orders_checkout_seller_key UNIQUE (checkout_id, seller_id),
  CONSTRAINT orders_number_check CHECK (number ~ '^[0-9]+-[0-9]+$'),
  CONSTRAINT orders_checkout_position_check CHECK (checkout_position >= 1),
  CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cod', 'instapay')),
  CONSTRAINT orders_delivery_fee_check CHECK (delivery_fee >= 0),
  CONSTRAINT orders_rounding_amount_check CHECK (abs(rounding_amount) <= 0.005),
  CONSTRAINT orders_version_check CHECK (version >= 1)
);
CREATE INDEX orders_organization_idx ON orders.orders (organization_id, id);
CREATE INDEX orders_seller_idx ON orders.orders (seller_id, id);
CREATE INDEX orders_status_idx ON orders.orders (status, placed_at);
GRANT SELECT, INSERT, UPDATE (status, version, updated_at) ON orders.orders TO orders_rw;
--rollback DROP TABLE orders.orders;

--changeset claude:202612151007-4
--comment: Order lines, the snapshot (architecture doc, "Order line snapshot"): the product and category ids, the item code (the barcode), the pack size, the quantity, the list price and the price charged with the tier that set it, the tax category and the VAT percent of the day (the VAT amount stays empty until VAT is itemized), the commission percent, amount and source (the promo period or agreement that set it, or the platform default) so a statement explains every line, and unit_cost for the platform's own stock. line_total is generated. Append-only for the app: a wrong line means a cancelled order, never an edit.
CREATE TABLE orders.order_lines (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  order_id uuid NOT NULL REFERENCES orders.orders (id),
  position smallint NOT NULL,
  offer_id uuid NOT NULL,
  quote_id uuid,
  product_id uuid NOT NULL,
  category_id uuid NOT NULL,
  item_code text,
  pack_quantity integer,
  pack_unit text,
  quantity integer NOT NULL,
  list_unit_price shared.money_amount NOT NULL,
  unit_price shared.money_amount NOT NULL,
  tier_min_quantity integer,
  tax_category text NOT NULL,
  vat_percent shared.percent,
  vat_amount shared.money_amount,
  commission_percent shared.percent NOT NULL,
  commission_amount shared.money_amount NOT NULL,
  commission_source_kind text NOT NULL,
  commission_source_id uuid,
  unit_cost shared.money_amount,
  line_total shared.money_amount GENERATED ALWAYS AS (unit_price * quantity) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_lines_order_position_key UNIQUE (order_id, position),
  CONSTRAINT order_lines_order_offer_key UNIQUE (order_id, offer_id),
  CONSTRAINT order_lines_position_check CHECK (position >= 1),
  CONSTRAINT order_lines_quantity_check CHECK (quantity >= coalesce(tier_min_quantity, 1)),
  CONSTRAINT order_lines_pack_check CHECK ((pack_quantity IS NULL) = (pack_unit IS NULL) AND (pack_quantity IS NULL OR pack_quantity >= 1)),
  CONSTRAINT order_lines_prices_check CHECK (list_unit_price > 0 AND unit_price > 0 AND unit_price <= list_unit_price),
  CONSTRAINT order_lines_tier_check CHECK (tier_min_quantity IS NULL OR tier_min_quantity >= 2),
  CONSTRAINT order_lines_vat_amount_check CHECK (vat_amount IS NULL OR vat_amount >= 0),
  CONSTRAINT order_lines_commission_amount_check CHECK (commission_amount >= 0),
  CONSTRAINT order_lines_commission_source_check CHECK (commission_source_kind IN ('promo', 'agreement', 'default') AND ((commission_source_kind = 'default') = (commission_source_id IS NULL))),
  CONSTRAINT order_lines_unit_cost_check CHECK (unit_cost IS NULL OR unit_cost >= 0)
);
CREATE INDEX order_lines_offer_idx ON orders.order_lines (offer_id);
GRANT SELECT, INSERT ON orders.order_lines TO orders_rw;
--rollback DROP TABLE orders.order_lines;

--changeset claude:202612151007-5
--comment: The product's name in every language it had when the order was placed (architecture doc, "Multilingual data" and "Order line snapshot"), so an order reads the same after the catalog changes. Append-only.
CREATE TABLE orders.order_line_translations (
  order_line_id uuid NOT NULL REFERENCES orders.order_lines (id),
  language_code text NOT NULL,
  product_name text NOT NULL,
  CONSTRAINT order_line_translations_pkey PRIMARY KEY (order_line_id, language_code),
  CONSTRAINT order_line_translations_product_name_check CHECK (length(product_name) BETWEEN 1 AND 200)
);
GRANT SELECT, INSERT ON orders.order_line_translations TO orders_rw;
--rollback DROP TABLE orders.order_line_translations;

--changeset claude:202612151007-6
--comment: The append-only status history (architecture doc, "Core tables"): one row per change, written in the transaction that moves orders.status, with who moved it (the buyer's team, the seller's team, staff, or the system's jobs) and the reason a rejection, a cancellation or a failed delivery carries. The first row records the placing, from no status.
CREATE TABLE orders.status_changes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  order_id uuid NOT NULL REFERENCES orders.orders (id),
  from_status orders.order_status,
  to_status orders.order_status NOT NULL,
  actor_kind text NOT NULL,
  changed_by uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT status_changes_distinct_check CHECK (from_status IS DISTINCT FROM to_status),
  CONSTRAINT status_changes_actor_kind_check CHECK (actor_kind IN ('buyer', 'seller', 'staff', 'system')),
  CONSTRAINT status_changes_changed_by_check CHECK ((actor_kind = 'system') = (changed_by IS NULL)),
  CONSTRAINT status_changes_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500)
);
CREATE INDEX status_changes_order_idx ON orders.status_changes (order_id, created_at);
GRANT SELECT, INSERT ON orders.status_changes TO orders_rw;
--rollback DROP TABLE orders.status_changes;

--changeset claude:202612151007-7
--comment: Totals derived from the lines (architecture doc, "Rounding"): the lines' total, the VAT itemized so far, the commission the platform keeps, and total_due = lines + delivery fee + rounding, always whole piastres.
CREATE VIEW orders.order_totals AS
SELECT o.id AS order_id,
  coalesce(sum(l.line_total), 0)::shared.money_amount AS lines_total,
  coalesce(sum(l.vat_amount), 0)::shared.money_amount AS vat_total,
  coalesce(sum(l.commission_amount), 0)::shared.money_amount AS commission_total,
  o.delivery_fee,
  o.rounding_amount,
  (coalesce(sum(l.line_total), 0) + o.delivery_fee + o.rounding_amount)::shared.money_amount AS total_due,
  count(l.id)::integer AS line_count
FROM orders.orders o
LEFT JOIN orders.order_lines l ON l.order_id = o.id
GROUP BY o.id;
GRANT SELECT ON orders.order_totals TO orders_rw;
--rollback DROP VIEW orders.order_totals;
