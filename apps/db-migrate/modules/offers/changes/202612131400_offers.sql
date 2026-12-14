--liquibase formatted sql logicalFilePath:offers/202612131400_offers.sql

--changeset claude:202612131400-1
--comment: Read copy of each seller's state (architecture doc, "Best offer"): Offers keeps what canSell() and the ranking need (status, score, the store name, the minimum order value) and applies a sellers.Seller* event only when its sequence number is higher than the one held, so events arriving out of order or twice change nothing (the sequence rule in "Modules and boundaries"). Written only by the consumer in infrastructure/on-seller-changed.ts, never by a request. seller_id is Sellers' id, a plain column (no foreign key across schemas).
CREATE TABLE offers.sellers (
  seller_id uuid PRIMARY KEY,
  name text NOT NULL,
  status text NOT NULL,
  score smallint NOT NULL DEFAULT 50,
  is_platform boolean NOT NULL DEFAULT false,
  region_code text NOT NULL,
  min_order_value shared.money_amount NOT NULL DEFAULT 0,
  sequence_number bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sellers_name_check CHECK (length(name) BETWEEN 1 AND 120),
  CONSTRAINT sellers_status_check CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
  CONSTRAINT sellers_score_check CHECK (score BETWEEN 0 AND 100),
  CONSTRAINT sellers_region_code_check CHECK (region_code ~ '^EG-[A-Z]{1,3}$'),
  CONSTRAINT sellers_min_order_value_check CHECK (min_order_value >= 0),
  CONSTRAINT sellers_sequence_number_check CHECK (sequence_number >= 1)
);
GRANT SELECT, INSERT, UPDATE ON offers.sellers TO offers_rw;
--rollback DROP TABLE offers.sellers;

--changeset claude:202612131400-2
--comment: The governorates a seller delivers to, with how (courier or the seller's own vehicles) and the fee, copied from the same seller events as offers.sellers and replaced as a whole list with each applied event. canSell() passes an offer for a buyer's governorate only when a row exists here.
CREATE TABLE offers.seller_zones (
  seller_id uuid NOT NULL REFERENCES offers.sellers (seller_id) ON DELETE CASCADE,
  region_code text NOT NULL,
  mode text NOT NULL,
  fee shared.money_amount NOT NULL DEFAULT 0,
  CONSTRAINT seller_zones_pkey PRIMARY KEY (seller_id, region_code),
  CONSTRAINT seller_zones_region_code_check CHECK (region_code ~ '^EG-[A-Z]{1,3}$'),
  CONSTRAINT seller_zones_mode_check CHECK (mode IN ('courier', 'self')),
  CONSTRAINT seller_zones_fee_check CHECK (fee >= 0)
);
CREATE INDEX seller_zones_region_idx ON offers.seller_zones (region_code, seller_id);
GRANT SELECT, INSERT, DELETE ON offers.seller_zones TO offers_rw;
--rollback DROP TABLE offers.seller_zones;

--changeset claude:202612131400-3
--comment: Seller offers on catalog products (architecture doc, "Core tables"): who sells a product, at what unit price, from what quantity (min_order_quantity) and how many days until it ships. product_id is Catalog's id and seller_id is Sellers' id, both checked through those modules' interfaces on write. One live offer per product and seller: withdrawn replaces soft delete, so the unique rule skips withdrawn rows (409 offers.offer_already_exists). expiry_from and expiry_to are the earliest and latest expiry dates of the stock on offer, so buyers know the shelf life they get. note is text the seller writes, kept with the language of its script. version is the optimistic lock (409 common.version_conflict on a stale write); event_sequence numbers the offer's events and grows with every one, including stock changes, which never touch version (architecture doc, "Stock": no stock write checks a version).
CREATE TABLE offers.offers (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  product_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active',
  unit_price shared.money_amount NOT NULL,
  min_order_quantity integer NOT NULL DEFAULT 1,
  lead_time_days integer NOT NULL DEFAULT 0,
  expiry_from date,
  expiry_to date,
  note text,
  note_language_code text,
  version bigint NOT NULL DEFAULT 1,
  event_sequence bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offers_status_check CHECK (status IN ('active', 'paused', 'withdrawn')),
  CONSTRAINT offers_unit_price_check CHECK (unit_price > 0),
  CONSTRAINT offers_min_order_quantity_check CHECK (min_order_quantity >= 1),
  CONSTRAINT offers_lead_time_days_check CHECK (lead_time_days >= 0),
  CONSTRAINT offers_expiry_check CHECK (expiry_to >= expiry_from),
  CONSTRAINT offers_note_check CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
  CONSTRAINT offers_note_language_check CHECK ((note IS NULL) = (note_language_code IS NULL)),
  CONSTRAINT offers_note_language_code_check CHECK (note_language_code IS NULL OR note_language_code ~ '^[a-z]{2}$'),
  CONSTRAINT offers_version_check CHECK (version >= 1),
  CONSTRAINT offers_event_sequence_check CHECK (event_sequence >= 0)
);
CREATE UNIQUE INDEX offers_product_seller_key ON offers.offers (product_id, seller_id) WHERE status <> 'withdrawn';
CREATE INDEX offers_seller_idx ON offers.offers (seller_id, id);
CREATE INDEX offers_product_idx ON offers.offers (product_id, id) WHERE status <> 'withdrawn';
GRANT SELECT, INSERT, UPDATE ON offers.offers TO offers_rw;
--rollback DROP TABLE offers.offers;

--changeset claude:202612131400-4
--comment: Quantity price breaks of an offer (architecture doc: replaces price_tiers[]): from min_quantity packs the unit price is unit_price. Each tier must cost less per unit than the offer's unit price and every smaller tier (422 offers.invalid_price_tiers), checked by the use case; the list is replaced as a whole with each change of the offer.
CREATE TABLE offers.price_tiers (
  offer_id uuid NOT NULL REFERENCES offers.offers (id) ON DELETE CASCADE,
  min_quantity integer NOT NULL,
  unit_price shared.money_amount NOT NULL,
  CONSTRAINT price_tiers_pkey PRIMARY KEY (offer_id, min_quantity),
  CONSTRAINT price_tiers_min_quantity_check CHECK (min_quantity >= 2),
  CONSTRAINT price_tiers_unit_price_check CHECK (unit_price > 0)
);
GRANT SELECT, INSERT, DELETE ON offers.price_tiers TO offers_rw;
--rollback DROP TABLE offers.price_tiers;

--changeset claude:202612131400-5
--comment: Stock of an offer (architecture doc, "Stock"): on_hand is what sits on the seller's shelf, reserved what checkouts hold (Phase 7), so on_hand - reserved is what buyers can still order. A seller's count is compare-and-set (WHERE on_hand = $seen; a stale count answers 409 offers.stock_changed) and may not go below reserved (422 offers.stock_below_reserved). average_cost is the weighted cost of own stock, kept by receipts (Phase 6). StockLow is published when the available quantity falls to low_stock_threshold or below.
CREATE TABLE offers.stock_levels (
  offer_id uuid PRIMARY KEY REFERENCES offers.offers (id),
  on_hand integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0,
  average_cost shared.money_amount,
  low_stock_threshold integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_levels_on_hand_check CHECK (on_hand >= 0),
  CONSTRAINT stock_levels_reserved_check CHECK (reserved >= 0 AND reserved <= on_hand),
  CONSTRAINT stock_levels_average_cost_check CHECK (average_cost IS NULL OR average_cost >= 0),
  CONSTRAINT stock_levels_low_stock_threshold_check CHECK (low_stock_threshold >= 0)
);
GRANT SELECT, INSERT, UPDATE ON offers.stock_levels TO offers_rw;
--rollback DROP TABLE offers.stock_levels;
