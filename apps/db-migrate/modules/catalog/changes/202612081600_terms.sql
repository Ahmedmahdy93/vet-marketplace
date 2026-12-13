--liquibase formatted sql logicalFilePath:catalog/202612081600_terms.sql

--changeset claude:202612081600-1
--comment: Categories (see "Core tables" and "Multilingual data" in the architecture doc): two levels, ordered by position among siblings, soft-deleted because products and order lines point at them. One name, optional description and slug per language in category_translations; category_slugs keeps every slug a category ever had per language, so an old address redirects and is never reused. A slug is NFC, lowercase, without spaces or ASCII punctuation (Arabic words stay Arabic). version grows with every change and numbers the category's events.
CREATE TABLE catalog.categories (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  parent_id uuid REFERENCES catalog.categories (id),
  level smallint NOT NULL,
  position integer NOT NULL DEFAULT 0,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  deleted_at timestamptz,
  CONSTRAINT categories_level_check CHECK (level IN (1, 2) AND (parent_id IS NULL) = (level = 1)),
  CONSTRAINT categories_version_check CHECK (version >= 1)
);
CREATE INDEX categories_parent_idx ON catalog.categories (parent_id, position) WHERE deleted_at IS NULL;
CREATE TABLE catalog.category_slugs (
  category_id uuid NOT NULL REFERENCES catalog.categories (id),
  language_code text NOT NULL,
  slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT category_slugs_pkey PRIMARY KEY (language_code, slug),
  CONSTRAINT category_slugs_category_key UNIQUE (category_id, language_code, slug),
  CONSTRAINT category_slugs_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT category_slugs_slug_check CHECK (
    length(slug) BETWEEN 1 AND 120
    AND slug = lower(slug)
    AND slug = normalize(slug, NFC)
    AND slug !~ '[\x00-\x2c\x2e\x2f\x3a-\x40\x5b-\x60\x7b-\x7f\x80-\xa0]'
    AND slug !~ '(^-|-$|--)'
  )
);
CREATE TABLE catalog.category_translations (
  category_id uuid NOT NULL REFERENCES catalog.categories (id),
  language_code text NOT NULL,
  name text NOT NULL,
  description text,
  slug text NOT NULL,
  CONSTRAINT category_translations_pkey PRIMARY KEY (category_id, language_code),
  CONSTRAINT category_translations_slug_fkey FOREIGN KEY (category_id, language_code, slug) REFERENCES catalog.category_slugs (category_id, language_code, slug),
  CONSTRAINT category_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT category_translations_name_check CHECK (length(name) BETWEEN 1 AND 160),
  CONSTRAINT category_translations_description_check CHECK (description IS NULL OR length(description) BETWEEN 1 AND 2000)
);
-- Slugs are history: never updated or deleted. Translations may change or go; categories are soft-deleted.
GRANT SELECT, INSERT, UPDATE (parent_id, level, position, version, updated_at, updated_by, deleted_at) ON catalog.categories TO catalog_rw;
GRANT SELECT, INSERT ON catalog.category_slugs TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name, description, slug), DELETE ON catalog.category_translations TO catalog_rw;
--rollback DROP TABLE catalog.category_translations;
--rollback DROP TABLE catalog.category_slugs;
--rollback DROP TABLE catalog.categories;

--changeset claude:202612081600-2
--comment: Brands, with the same translation and slug history shape as categories (a brand page per language). Soft-deleted because products point at them.
CREATE TABLE catalog.brands (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  deleted_at timestamptz,
  CONSTRAINT brands_version_check CHECK (version >= 1)
);
CREATE TABLE catalog.brand_slugs (
  brand_id uuid NOT NULL REFERENCES catalog.brands (id),
  language_code text NOT NULL,
  slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brand_slugs_pkey PRIMARY KEY (language_code, slug),
  CONSTRAINT brand_slugs_brand_key UNIQUE (brand_id, language_code, slug),
  CONSTRAINT brand_slugs_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT brand_slugs_slug_check CHECK (
    length(slug) BETWEEN 1 AND 120
    AND slug = lower(slug)
    AND slug = normalize(slug, NFC)
    AND slug !~ '[\x00-\x2c\x2e\x2f\x3a-\x40\x5b-\x60\x7b-\x7f\x80-\xa0]'
    AND slug !~ '(^-|-$|--)'
  )
);
CREATE TABLE catalog.brand_translations (
  brand_id uuid NOT NULL REFERENCES catalog.brands (id),
  language_code text NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  CONSTRAINT brand_translations_pkey PRIMARY KEY (brand_id, language_code),
  CONSTRAINT brand_translations_slug_fkey FOREIGN KEY (brand_id, language_code, slug) REFERENCES catalog.brand_slugs (brand_id, language_code, slug),
  CONSTRAINT brand_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT brand_translations_name_check CHECK (length(name) BETWEEN 1 AND 160)
);
GRANT SELECT, INSERT, UPDATE (version, updated_at, updated_by, deleted_at) ON catalog.brands TO catalog_rw;
GRANT SELECT, INSERT ON catalog.brand_slugs TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name, slug), DELETE ON catalog.brand_translations TO catalog_rw;
--rollback DROP TABLE catalog.brand_translations;
--rollback DROP TABLE catalog.brand_slugs;
--rollback DROP TABLE catalog.brands;

--changeset claude:202612081600-3
--comment: Manufacturers and active ingredients: a name per language, no page of their own, so no slug. Each name is unique within its language, case ignored, so the same maker is not entered twice. Deleted outright, which the products that point at them forbid.
CREATE TABLE catalog.manufacturers (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT manufacturers_version_check CHECK (version >= 1)
);
CREATE TABLE catalog.manufacturer_translations (
  manufacturer_id uuid NOT NULL REFERENCES catalog.manufacturers (id),
  language_code text NOT NULL,
  name text NOT NULL,
  CONSTRAINT manufacturer_translations_pkey PRIMARY KEY (manufacturer_id, language_code),
  CONSTRAINT manufacturer_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT manufacturer_translations_name_check CHECK (length(name) BETWEEN 1 AND 160)
);
CREATE UNIQUE INDEX manufacturer_translations_name_key ON catalog.manufacturer_translations (language_code, lower(name));
CREATE TABLE catalog.active_ingredients (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT active_ingredients_version_check CHECK (version >= 1)
);
CREATE TABLE catalog.active_ingredient_translations (
  active_ingredient_id uuid NOT NULL REFERENCES catalog.active_ingredients (id),
  language_code text NOT NULL,
  name text NOT NULL,
  CONSTRAINT active_ingredient_translations_pkey PRIMARY KEY (active_ingredient_id, language_code),
  CONSTRAINT active_ingredient_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT active_ingredient_translations_name_check CHECK (length(name) BETWEEN 1 AND 160)
);
CREATE UNIQUE INDEX active_ingredient_translations_name_key ON catalog.active_ingredient_translations (language_code, lower(name));
GRANT SELECT, INSERT, UPDATE (version, updated_at, updated_by), DELETE ON catalog.manufacturers TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name), DELETE ON catalog.manufacturer_translations TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (version, updated_at, updated_by), DELETE ON catalog.active_ingredients TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name), DELETE ON catalog.active_ingredient_translations TO catalog_rw;
--rollback DROP TABLE catalog.active_ingredient_translations;
--rollback DROP TABLE catalog.active_ingredients;
--rollback DROP TABLE catalog.manufacturer_translations;
--rollback DROP TABLE catalog.manufacturers;

--changeset claude:202612081600-4
--comment: Species and pack units are keyed by a short code that products, filters and CSV files use (dog, cat, poultry; box, vial, ml), with a name per language. id numbers their events. Deleted outright while nothing points at them.
CREATE TABLE catalog.species (
  code text PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT uuidv7(),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT species_code_check CHECK (code ~ '^[a-z][a-z0-9_]{0,30}$'),
  CONSTRAINT species_version_check CHECK (version >= 1)
);
CREATE TABLE catalog.species_translations (
  species_code text NOT NULL REFERENCES catalog.species (code),
  language_code text NOT NULL,
  name text NOT NULL,
  CONSTRAINT species_translations_pkey PRIMARY KEY (species_code, language_code),
  CONSTRAINT species_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT species_translations_name_check CHECK (length(name) BETWEEN 1 AND 160)
);
CREATE TABLE catalog.pack_units (
  code text PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT uuidv7(),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT pack_units_code_check CHECK (code ~ '^[a-z][a-z0-9_]{0,30}$'),
  CONSTRAINT pack_units_version_check CHECK (version >= 1)
);
CREATE TABLE catalog.pack_unit_translations (
  pack_unit_code text NOT NULL REFERENCES catalog.pack_units (code),
  language_code text NOT NULL,
  name text NOT NULL,
  CONSTRAINT pack_unit_translations_pkey PRIMARY KEY (pack_unit_code, language_code),
  CONSTRAINT pack_unit_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT pack_unit_translations_name_check CHECK (length(name) BETWEEN 1 AND 160)
);
GRANT SELECT, INSERT, UPDATE (version, updated_at, updated_by), DELETE ON catalog.species TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name), DELETE ON catalog.species_translations TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (version, updated_at, updated_by), DELETE ON catalog.pack_units TO catalog_rw;
GRANT SELECT, INSERT, UPDATE (name), DELETE ON catalog.pack_unit_translations TO catalog_rw;
--rollback DROP TABLE catalog.pack_unit_translations;
--rollback DROP TABLE catalog.pack_units;
--rollback DROP TABLE catalog.species_translations;
--rollback DROP TABLE catalog.species;
