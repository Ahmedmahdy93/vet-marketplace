--liquibase formatted sql logicalFilePath:catalog/202612151200_merges_requests.sql

--changeset claude:202612151200-1
--comment: Merging duplicate products (spec, "Admin and operations": merge duplicates). A product merged into another is soft-deleted with merged_into_id naming the survivor: its slugs move to the survivor, so every old address redirects there, its translations go, and what the survivor lacked (barcode, brand, manufacturer, pack size, a language, species, ingredients, images) is taken over. The column grants let the merge move slug and image rows: the one exception to slugs being history that is never updated.
ALTER TABLE catalog.products ADD COLUMN merged_into_id uuid REFERENCES catalog.products (id);
ALTER TABLE catalog.products ADD CONSTRAINT products_merged_into_check CHECK (merged_into_id IS NULL OR (deleted_at IS NOT NULL AND merged_into_id <> id));
GRANT UPDATE (merged_into_id) ON catalog.products TO catalog_rw;
GRANT UPDATE (product_id) ON catalog.product_slugs TO catalog_rw;
GRANT UPDATE (product_id) ON catalog.product_images TO catalog_rw;
--rollback REVOKE UPDATE (product_id) ON catalog.product_images FROM catalog_rw;
--rollback REVOKE UPDATE (product_id) ON catalog.product_slugs FROM catalog_rw;
--rollback REVOKE UPDATE (merged_into_id) ON catalog.products FROM catalog_rw;
--rollback ALTER TABLE catalog.products DROP CONSTRAINT products_merged_into_check;
--rollback ALTER TABLE catalog.products DROP COLUMN merged_into_id;

--changeset claude:202612151200-2 runInTransaction:false
--comment: The index that finds what a product was merged into, built without locking the products table (the concurrent index pattern of the changelog lint).
SET lock_timeout = '10min';
DROP INDEX CONCURRENTLY IF EXISTS catalog.products_merged_into_idx;
CREATE INDEX CONCURRENTLY products_merged_into_idx ON catalog.products (merged_into_id) WHERE merged_into_id IS NOT NULL;
RESET lock_timeout;
--rollback DROP INDEX CONCURRENTLY IF EXISTS catalog.products_merged_into_idx;

--changeset claude:202612151200-3 runInTransaction:false
--comment: The trigram index the duplicate finder matches product names with (pg_trgm comes from the bootstrap changelog), built without locking the translations table.
SET lock_timeout = '10min';
DROP INDEX CONCURRENTLY IF EXISTS catalog.product_translations_name_trgm_idx;
CREATE INDEX CONCURRENTLY product_translations_name_trgm_idx ON catalog.product_translations USING gin (lower(name) gin_trgm_ops);
RESET lock_timeout;
--rollback DROP INDEX CONCURRENTLY IF EXISTS catalog.product_translations_name_trgm_idx;

--changeset claude:202612151200-4
--comment: Pairs of products staff judged not to be duplicates, so the finder stops listing them until someone restores the pair. The lower id comes first; the row's id is the aggregate id of the audit events the dismissal and its restoration publish.
CREATE TABLE catalog.duplicate_dismissals (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  other_id uuid NOT NULL REFERENCES catalog.products (id),
  dismissed_by uuid,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duplicate_dismissals_pair_key UNIQUE (product_id, other_id),
  CONSTRAINT duplicate_dismissals_order_check CHECK (product_id < other_id)
);
GRANT SELECT, INSERT, DELETE ON catalog.duplicate_dismissals TO catalog_rw;
--rollback DROP TABLE catalog.duplicate_dismissals;

--changeset claude:202612151200-5
--comment: Product requests (spec, "Catalog": sellers request a product that is missing; admin approves it before it goes live, to keep the catalog clean and avoid duplicates). A seller's team describes the product as they know it, in the words they write, kept with the language of its script and never translated (architecture doc, "Multilingual data"); staff approve the request by naming the product it became, or reject it with a reason the seller reads. version grows with every change and numbers the request's events. Photos are product_image uploads, so an approval can attach them to the new product.
CREATE TABLE catalog.product_requests (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  seller_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'open',
  product_name text NOT NULL,
  name_language_code text NOT NULL,
  brand_text text,
  barcode text,
  pack_text text,
  category_id uuid REFERENCES catalog.categories (id),
  details text,
  details_language_code text,
  product_id uuid REFERENCES catalog.products (id),
  reason text,
  decided_by uuid,
  decided_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_requests_status_check CHECK (status IN ('open', 'approved', 'rejected', 'withdrawn')),
  CONSTRAINT product_requests_name_check CHECK (length(product_name) BETWEEN 1 AND 200),
  CONSTRAINT product_requests_brand_check CHECK (brand_text IS NULL OR length(brand_text) BETWEEN 1 AND 160),
  CONSTRAINT product_requests_barcode_check CHECK (barcode IS NULL OR barcode ~ '^[0-9]{8,14}$'),
  CONSTRAINT product_requests_pack_check CHECK (pack_text IS NULL OR length(pack_text) BETWEEN 1 AND 80),
  CONSTRAINT product_requests_details_check CHECK ((details IS NULL) = (details_language_code IS NULL) AND (details IS NULL OR length(details) BETWEEN 1 AND 2000)),
  CONSTRAINT product_requests_language_check CHECK (name_language_code ~ '^[a-z]{2}$' AND (details_language_code IS NULL OR details_language_code ~ '^[a-z]{2}$')),
  CONSTRAINT product_requests_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT product_requests_decision_check CHECK (
    (status IN ('open', 'withdrawn') AND decided_at IS NULL AND product_id IS NULL AND reason IS NULL)
    OR (status = 'approved' AND decided_at IS NOT NULL AND product_id IS NOT NULL)
    OR (status = 'rejected' AND decided_at IS NOT NULL AND reason IS NOT NULL)
  ),
  CONSTRAINT product_requests_version_check CHECK (version >= 1)
);
CREATE INDEX product_requests_seller_idx ON catalog.product_requests (seller_id, id);
CREATE INDEX product_requests_status_idx ON catalog.product_requests (status, id);
CREATE TABLE catalog.product_request_images (
  request_id uuid NOT NULL REFERENCES catalog.product_requests (id),
  storage_key text NOT NULL,
  position integer NOT NULL,
  CONSTRAINT product_request_images_pkey PRIMARY KEY (request_id, position),
  CONSTRAINT product_request_images_key_check CHECK (storage_key ~ '^product-images/')
);
GRANT SELECT, INSERT, UPDATE (status, product_id, reason, decided_by, decided_at, version, updated_at) ON catalog.product_requests TO catalog_rw;
GRANT SELECT, INSERT ON catalog.product_request_images TO catalog_rw;
--rollback DROP TABLE catalog.product_request_images;
--rollback DROP TABLE catalog.product_requests;

--changeset claude:202612151200-6
--comment: Images named by URL in a products file (implementation plan, Phase 6: the supplier's full product file, with images, imports cleanly). The import records each URL here in the file's transaction; the worker fetches it into the bucket and attaches it to the product afterwards, so the import answers at once and no file passes through the API. Staff read the outcome per product; a failed fetch keeps its reason, never the image.
CREATE TABLE catalog.image_fetches (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  source_url text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'queued',
  storage_key text,
  failure text,
  requested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT image_fetches_url_check CHECK (length(source_url) BETWEEN 1 AND 2048 AND source_url ~ '^https?://'),
  CONSTRAINT image_fetches_status_check CHECK (status IN ('queued', 'done', 'failed')),
  CONSTRAINT image_fetches_outcome_check CHECK ((status = 'queued') = (finished_at IS NULL) AND (status <> 'done' OR storage_key IS NOT NULL) AND (status <> 'failed' OR failure IS NOT NULL)),
  CONSTRAINT image_fetches_failure_check CHECK (failure IS NULL OR length(failure) <= 200)
);
CREATE INDEX image_fetches_product_idx ON catalog.image_fetches (product_id, id);
CREATE INDEX image_fetches_queued_idx ON catalog.image_fetches (id) WHERE status = 'queued';
GRANT SELECT, INSERT, UPDATE (status, storage_key, failure, finished_at) ON catalog.image_fetches TO catalog_rw;
--rollback DROP TABLE catalog.image_fetches;
