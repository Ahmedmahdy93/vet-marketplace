--liquibase formatted sql logicalFilePath:catalog/202612081700_products.sql

--changeset claude:202612081700-1
--comment: Products (see "Core tables", "Multilingual data" and "Regulated products" in the architecture doc): the shared page every seller's offers attach to. A product points at its category, brand, manufacturer and pack unit; carries the regulated-product classes (dispensing, storage) and its tax category (a Platform code, checked through its interface, so no cross-schema key); and is draft until staff publish it, which needs name, slug and description in every required language plus a pack size. The barcode (GTIN, 8 to 14 digits) is unique among live products. Soft-deleted because offers and order lines point at products. version grows with every change and numbers the product's events.
CREATE TABLE catalog.products (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  category_id uuid NOT NULL REFERENCES catalog.categories (id),
  brand_id uuid REFERENCES catalog.brands (id),
  manufacturer_id uuid REFERENCES catalog.manufacturers (id),
  barcode text,
  pack_quantity integer,
  pack_unit_code text REFERENCES catalog.pack_units (code),
  dispensing_class text NOT NULL DEFAULT 'otc',
  storage_class text NOT NULL DEFAULT 'ambient',
  tax_category text NOT NULL DEFAULT 'standard',
  status text NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  deleted_at timestamptz,
  CONSTRAINT products_barcode_check CHECK (barcode IS NULL OR barcode ~ '^[0-9]{8,14}$'),
  CONSTRAINT products_pack_check CHECK ((pack_quantity IS NULL) = (pack_unit_code IS NULL) AND (pack_quantity IS NULL OR pack_quantity >= 1)),
  CONSTRAINT products_dispensing_class_check CHECK (dispensing_class IN ('otc', 'prescription', 'controlled')),
  CONSTRAINT products_storage_class_check CHECK (storage_class IN ('ambient', 'chilled', 'frozen')),
  CONSTRAINT products_tax_category_check CHECK (tax_category ~ '^[a-z][a-z_]{0,30}$'),
  CONSTRAINT products_status_check CHECK (status IN ('draft', 'published') AND (status = 'draft' OR published_at IS NOT NULL)),
  CONSTRAINT products_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX products_barcode_key ON catalog.products (barcode) WHERE deleted_at IS NULL;
CREATE INDEX products_category_idx ON catalog.products (category_id) WHERE deleted_at IS NULL;
CREATE INDEX products_brand_idx ON catalog.products (brand_id) WHERE deleted_at IS NULL;
CREATE INDEX products_manufacturer_idx ON catalog.products (manufacturer_id) WHERE deleted_at IS NULL;
CREATE INDEX products_pack_unit_idx ON catalog.products (pack_unit_code) WHERE deleted_at IS NULL;
CREATE TABLE catalog.product_slugs (
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  language_code text NOT NULL,
  slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_slugs_pkey PRIMARY KEY (language_code, slug),
  CONSTRAINT product_slugs_product_key UNIQUE (product_id, language_code, slug),
  CONSTRAINT product_slugs_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT product_slugs_slug_check CHECK (
    length(slug) BETWEEN 1 AND 120
    AND slug = lower(slug)
    AND slug = normalize(slug, NFC)
    AND slug !~ '[\x00-\x2c\x2e\x2f\x3a-\x40\x5b-\x60\x7b-\x7f\x80-\xa0]'
    AND slug !~ '(^-|-$|--)'
  )
);
CREATE TABLE catalog.product_translations (
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  language_code text NOT NULL,
  name text NOT NULL,
  description text,
  slug text NOT NULL,
  CONSTRAINT product_translations_pkey PRIMARY KEY (product_id, language_code),
  CONSTRAINT product_translations_slug_fkey FOREIGN KEY (product_id, language_code, slug) REFERENCES catalog.product_slugs (product_id, language_code, slug),
  CONSTRAINT product_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT product_translations_name_check CHECK (length(name) BETWEEN 1 AND 200),
  CONSTRAINT product_translations_description_check CHECK (description IS NULL OR length(description) BETWEEN 1 AND 5000)
);
-- Slugs are history: never updated or deleted. Products are soft-deleted; their translations may change or go.
GRANT SELECT, INSERT, UPDATE (category_id, brand_id, manufacturer_id, barcode, pack_quantity, pack_unit_code, dispensing_class, storage_class, tax_category, status, published_at, version, updated_at, updated_by, deleted_at) ON catalog.products TO catalog_rw;
GRANT SELECT, INSERT ON catalog.product_slugs TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name, description, slug), DELETE ON catalog.product_translations TO catalog_rw;
--rollback DROP TABLE catalog.product_translations;
--rollback DROP TABLE catalog.product_slugs;
--rollback DROP TABLE catalog.products;

--changeset claude:202612081700-2
--comment: What a product is for and made of: the species it is tagged with (replaces a species array, so filters can use an index) and its active ingredients with their strength, several for a combination product, in the order they are listed on the pack.
CREATE TABLE catalog.product_species (
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  species_code text NOT NULL REFERENCES catalog.species (code),
  CONSTRAINT product_species_pkey PRIMARY KEY (product_id, species_code)
);
CREATE INDEX product_species_species_idx ON catalog.product_species (species_code);
CREATE TABLE catalog.product_ingredients (
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  ingredient_id uuid NOT NULL REFERENCES catalog.active_ingredients (id),
  strength text,
  position integer NOT NULL DEFAULT 0,
  CONSTRAINT product_ingredients_pkey PRIMARY KEY (product_id, ingredient_id),
  CONSTRAINT product_ingredients_strength_check CHECK (strength IS NULL OR length(strength) BETWEEN 1 AND 80)
);
CREATE INDEX product_ingredients_ingredient_idx ON catalog.product_ingredients (ingredient_id);
GRANT SELECT, INSERT, DELETE ON catalog.product_species TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (strength, position), DELETE ON catalog.product_ingredients TO catalog_rw;
--rollback DROP TABLE catalog.product_ingredients;
--rollback DROP TABLE catalog.product_species;

--changeset claude:202612081700-3
--comment: Product images: the key of an object the browser uploaded to the uploads bucket under product-images/ (files never pass through the API), in display order; the first is the main image. The object is checked to exist before the row is written and removed with it.
CREATE TABLE catalog.product_images (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  product_id uuid NOT NULL REFERENCES catalog.products (id),
  storage_key text NOT NULL,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  CONSTRAINT product_images_storage_key_key UNIQUE (storage_key),
  CONSTRAINT product_images_storage_key_check CHECK (storage_key ~ '^product-images/'),
  CONSTRAINT product_images_size_bytes_check CHECK (size_bytes > 0)
);
CREATE INDEX product_images_product_idx ON catalog.product_images (product_id, position);
GRANT SELECT, INSERT, UPDATE (position), DELETE ON catalog.product_images TO catalog_rw;
--rollback DROP TABLE catalog.product_images;
