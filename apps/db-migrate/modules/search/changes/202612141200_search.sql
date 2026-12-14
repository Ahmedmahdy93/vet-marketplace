--liquibase formatted sql logicalFilePath:search/202612141200_search.sql

--changeset claude:202612141200-1 splitStatements:false
--comment: Arabic normalisation and light stemming for documents and queries (architecture doc, "Search per language"): one IMMUTABLE function, so the generated columns of the documents and the queries agree. normalize_text lowercases, converts Arabic-Indic digits, drops diacritics and tatweel, maps أ إ آ ٱ to ا, ة to ه and ى to ي (and the Persian letters ڤ پ چ گ ک ی to their Arabic forms), splits the text into words of Arabic letters, Latin letters and digits, and strips the article and the common suffixes of each Arabic word (the light10 rules, twice, keeping at least three letters). Latin words are only lowercased: the english configuration stems them. RDS cannot load dictionary files, so stop words and synonyms are tables, applied by the application.
CREATE OR REPLACE FUNCTION search.stem_word(word text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
RETURN regexp_replace(
  regexp_replace(
    regexp_replace(word, '^(وال|بال|كال|فال|لل|ال)(?=.{2})', ''),
    '(?<=.{3})(ها|ان|ات|ون|ين|يه|ه|ي)$',
    ''
  ),
  '(?<=.{3})(ها|ان|ات|ون|ين|يه|ه|ي)$',
  ''
);

CREATE OR REPLACE FUNCTION search.normalize_text(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
RETURN (
  SELECT coalesce(string_agg(search.stem_word(word), ' ' ORDER BY ordinality), '')
  FROM regexp_split_to_table(
    translate(
      regexp_replace(lower(input), '[ً-ْٰـ]', '', 'g'),
      '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹أإآٱةىڤپچگکی',
      '01234567890123456789ااااهيفبجككي'
    ),
    '[^ؠ-يٮ-ەۺ-ۿ0-9a-z]+'
  ) WITH ORDINALITY AS words (word, ordinality)
  WHERE word <> ''
);
--rollback DROP FUNCTION search.normalize_text(text);
--rollback DROP FUNCTION search.stem_word(text);

--changeset claude:202612141200-2
--comment: Read copy of Catalog's terms (categories, brands, manufacturers, species, active ingredients, pack units) with their text in every language, from catalog.CatalogTermUpdated by the sequence rule ("Modules and boundaries"): a document names a product's brand, category and species, so Search needs the names, and renaming a term rebuilds the documents that carry it. Written only by the consumer and the rebuild job. Ids are Catalog's, plain columns (no foreign key across schemas).
CREATE TABLE search.terms (
  term_id uuid PRIMARY KEY,
  kind text NOT NULL,
  code text,
  parent_id uuid,
  position integer,
  deleted boolean NOT NULL DEFAULT false,
  sequence_number bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT terms_kind_check CHECK (kind IN ('category', 'brand', 'manufacturer', 'species', 'active_ingredient', 'pack_unit')),
  CONSTRAINT terms_sequence_number_check CHECK (sequence_number >= 1)
);
CREATE INDEX terms_kind_code_idx ON search.terms (kind, code);
CREATE INDEX terms_parent_idx ON search.terms (parent_id) WHERE parent_id IS NOT NULL;
CREATE TABLE search.term_translations (
  term_id uuid NOT NULL REFERENCES search.terms (term_id) ON DELETE CASCADE,
  language_code text NOT NULL,
  name text NOT NULL,
  slug text,
  CONSTRAINT term_translations_pkey PRIMARY KEY (term_id, language_code),
  CONSTRAINT term_translations_language_code_check CHECK (language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON search.terms TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.term_translations TO search_rw;
--rollback DROP TABLE search.term_translations;
--rollback DROP TABLE search.terms;

--changeset claude:202612141200-3
--comment: Read copy of Catalog's products from catalog.ProductUpdated and catalog.ProductPublished by the sequence rule, with the child rows a document is built from (text per language, species, active ingredients). The documents are a pure function of these copies and of the terms, so a term change rebuilds them from here, and the rebuild job refreshes them from Catalog's public interface. Drafts and deleted products keep a row (so a later event applies in order) but get no document.
CREATE TABLE search.products (
  product_id uuid PRIMARY KEY,
  status text NOT NULL,
  deleted boolean NOT NULL DEFAULT false,
  category_id uuid NOT NULL,
  brand_id uuid,
  manufacturer_id uuid,
  barcode text,
  pack_quantity integer,
  pack_unit_code text,
  dispensing_class text NOT NULL,
  storage_class text NOT NULL,
  image_key text,
  published_at timestamptz,
  sequence_number bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_status_check CHECK (status IN ('draft', 'published')),
  CONSTRAINT products_sequence_number_check CHECK (sequence_number >= 1)
);
CREATE INDEX products_category_idx ON search.products (category_id) WHERE status = 'published' AND NOT deleted;
CREATE INDEX products_brand_idx ON search.products (brand_id) WHERE brand_id IS NOT NULL;
CREATE INDEX products_manufacturer_idx ON search.products (manufacturer_id) WHERE manufacturer_id IS NOT NULL;
CREATE INDEX products_pack_unit_idx ON search.products (pack_unit_code) WHERE pack_unit_code IS NOT NULL;
CREATE TABLE search.product_translations (
  product_id uuid NOT NULL REFERENCES search.products (product_id) ON DELETE CASCADE,
  language_code text NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  CONSTRAINT product_translations_pkey PRIMARY KEY (product_id, language_code),
  CONSTRAINT product_translations_language_code_check CHECK (language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);
CREATE TABLE search.product_species (
  product_id uuid NOT NULL REFERENCES search.products (product_id) ON DELETE CASCADE,
  species_code text NOT NULL,
  CONSTRAINT product_species_pkey PRIMARY KEY (product_id, species_code)
);
CREATE INDEX product_species_code_idx ON search.product_species (species_code, product_id);
CREATE TABLE search.product_ingredients (
  product_id uuid NOT NULL REFERENCES search.products (product_id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL,
  position smallint NOT NULL,
  CONSTRAINT product_ingredients_pkey PRIMARY KEY (product_id, ingredient_id)
);
CREATE INDEX product_ingredients_ingredient_idx ON search.product_ingredients (ingredient_id, product_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON search.products TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.product_translations TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.product_species TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.product_ingredients TO search_rw;
--rollback DROP TABLE search.product_ingredients;
--rollback DROP TABLE search.product_species;
--rollback DROP TABLE search.product_translations;
--rollback DROP TABLE search.products;

--changeset claude:202612141200-4
--comment: Read copy of what Offers says about each offer in offers.OfferChanged, by the sequence rule: whether the offer passes canSell() at all, where (the governorates the event lists), the unit price and whether it is in stock. Search joins this at query time, so a result shows only what a visitor in that governorate can buy, with the price it starts from, and a stock or price change never rebuilds a document. A withdrawn or paused offer keeps its row with sellable = false.
CREATE TABLE search.offers (
  offer_id uuid PRIMARY KEY,
  product_id uuid NOT NULL,
  sellable boolean NOT NULL,
  in_stock boolean NOT NULL,
  unit_price shared.money_amount NOT NULL,
  seller_score smallint NOT NULL DEFAULT 50,
  sequence_number bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offers_unit_price_check CHECK (unit_price > 0),
  CONSTRAINT offers_seller_score_check CHECK (seller_score BETWEEN 0 AND 100),
  CONSTRAINT offers_sequence_number_check CHECK (sequence_number >= 1)
);
CREATE INDEX offers_product_idx ON search.offers (product_id) WHERE sellable;
CREATE TABLE search.offer_regions (
  offer_id uuid NOT NULL REFERENCES search.offers (offer_id) ON DELETE CASCADE,
  region_code text NOT NULL,
  CONSTRAINT offer_regions_pkey PRIMARY KEY (offer_id, region_code),
  CONSTRAINT offer_regions_region_code_check CHECK (region_code ~ '^EG-[A-Z]{1,3}$')
);
CREATE INDEX offer_regions_region_idx ON search.offer_regions (region_code, offer_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON search.offers TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.offer_regions TO search_rw;
--rollback DROP TABLE search.offer_regions;
--rollback DROP TABLE search.offers;

--changeset claude:202612141200-5
--comment: One search document per published product and language (architecture doc, "Search per language"): the product's text with the names of its brand, manufacturer, category (and the category's parent), species and active ingredients in that language, rebuilt from the copies above. The text search vector is a generated column, so the index can never disagree with the text: English goes through PostgreSQL's english configuration (stems and stop words), every other language through search.normalize_text and the simple configuration. The name weighs most, the names of the terms next, the description least. fuzzy_text (the name with the brand and the active ingredients, normalised) feeds the trigram index that catches typos.
CREATE TABLE search.documents (
  product_id uuid NOT NULL REFERENCES search.products (product_id) ON DELETE CASCADE,
  language_code text NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  brand_name text,
  manufacturer_name text,
  category_names text NOT NULL DEFAULT '',
  species_names text NOT NULL DEFAULT '',
  ingredient_names text NOT NULL DEFAULT '',
  pack_text text,
  barcode text,
  published_at timestamptz NOT NULL,
  fuzzy_text text GENERATED ALWAYS AS (search.normalize_text(name || ' ' || coalesce(brand_name, '') || ' ' || ingredient_names)) STORED,
  vector tsvector GENERATED ALWAYS AS (
    CASE WHEN language_code = 'en' THEN
      setweight(to_tsvector('english', name), 'A')
      || setweight(to_tsvector('english', coalesce(brand_name, '') || ' ' || coalesce(manufacturer_name, '') || ' ' || category_names || ' ' || species_names || ' ' || ingredient_names || ' ' || coalesce(pack_text, '') || ' ' || coalesce(barcode, '')), 'B')
      || setweight(to_tsvector('english', coalesce(description, '')), 'C')
    ELSE
      setweight(to_tsvector('simple', search.normalize_text(name)), 'A')
      || setweight(to_tsvector('simple', search.normalize_text(coalesce(brand_name, '') || ' ' || coalesce(manufacturer_name, '') || ' ' || category_names || ' ' || species_names || ' ' || ingredient_names || ' ' || coalesce(pack_text, '') || ' ' || coalesce(barcode, ''))), 'B')
      || setweight(to_tsvector('simple', search.normalize_text(coalesce(description, ''))), 'C')
    END
  ) STORED,
  CONSTRAINT documents_pkey PRIMARY KEY (product_id, language_code),
  CONSTRAINT documents_language_code_check CHECK (language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);
CREATE INDEX documents_vector_idx ON search.documents USING gin (vector);
CREATE INDEX documents_fuzzy_text_trgm_idx ON search.documents USING gin (fuzzy_text gin_trgm_ops);
CREATE INDEX documents_published_idx ON search.documents (published_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON search.documents TO search_rw;
--rollback DROP TABLE search.documents;

--changeset claude:202612141200-6
--comment: Stop words and synonyms per language, tables because RDS cannot load dictionary files. Staff edit them at /v1/admin/search; a word is kept as typed and as its stem (search.normalize_text), and the stem is what a query is compared with. A word belongs to at most one synonym group of its language. created_by is null for the rows a changeset inserted.
CREATE TABLE search.stop_words (
  language_code text NOT NULL,
  stem text NOT NULL,
  word text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stop_words_pkey PRIMARY KEY (language_code, stem),
  CONSTRAINT stop_words_language_code_check CHECK (language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
  CONSTRAINT stop_words_stem_check CHECK (stem <> '')
);
CREATE TABLE search.synonym_groups (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  language_code text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT synonym_groups_language_code_check CHECK (language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);
CREATE INDEX synonym_groups_language_idx ON search.synonym_groups (language_code, created_at);
CREATE TABLE search.synonym_words (
  group_id uuid NOT NULL REFERENCES search.synonym_groups (id) ON DELETE CASCADE,
  language_code text NOT NULL,
  stem text NOT NULL,
  word text NOT NULL,
  CONSTRAINT synonym_words_pkey PRIMARY KEY (group_id, stem),
  CONSTRAINT synonym_words_language_stem_key UNIQUE (language_code, stem),
  CONSTRAINT synonym_words_stem_check CHECK (stem <> '')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON search.stop_words TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.synonym_groups TO search_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON search.synonym_words TO search_rw;
--rollback DROP TABLE search.synonym_words;
--rollback DROP TABLE search.synonym_groups;
--rollback DROP TABLE search.stop_words;

--changeset claude:202612141200-7
--comment: The launch lists: Arabic function words a buyer types around what they look for (في, عايز, ...) and the broken plurals and spellings Arabic and English stems do not join (قطة and قطط, حقنة and سرنجة, dewormer and wormer). Inserted only where missing, so staff edits stay. The group ids are derived from the words so a rerun finds its rows.
INSERT INTO search.stop_words (language_code, stem, word)
SELECT DISTINCT ON (search.normalize_text(word)) 'ar', search.normalize_text(word), word
FROM unnest(ARRAY[
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'الذين', 'ما', 'لا', 'لم', 'لن', 'هل', 'أن', 'إن',
  'كان', 'كانت', 'عند', 'لدى', 'حتى', 'بين', 'بعد', 'قبل', 'فوق', 'تحت', 'أو', 'ثم', 'كل', 'بعض', 'أي', 'أيضا', 'جدا', 'غير', 'بدون', 'لكن',
  'و', 'يا', 'نعم', 'لو', 'إذا', 'كما', 'مثل', 'هو', 'هي', 'هم', 'أنا', 'نحن', 'أنت', 'عايز', 'عاوز', 'عايزة', 'محتاج', 'محتاجة', 'أريد', 'ابحث', 'بحث'
]) AS word
WHERE search.normalize_text(word) <> ''
ON CONFLICT DO NOTHING;
INSERT INTO search.stop_words (language_code, stem, word)
SELECT DISTINCT ON (search.normalize_text(word)) 'en', search.normalize_text(word), word
FROM unnest(ARRAY['want', 'need', 'buy', 'please', 'looking']) AS word
ON CONFLICT DO NOTHING;
INSERT INTO search.synonym_groups (id, language_code)
SELECT md5('search.synonyms:ar:' || words)::uuid, 'ar'
FROM unnest(ARRAY[
  'قطة قطط قط كاتس', 'كلب كلاب', 'حصان خيول خيل أحصنة', 'بقرة أبقار بقر ماشية مواشي', 'جاموسة جاموس', 'جمل جمال إبل', 'خروف خرفان أغنام غنم ضأن',
  'ماعز معز معزة', 'دجاج دجاجة فراخ دواجن كتاكيت', 'طيور طير عصافير عصفور', 'أرنب أرانب', 'سمك أسماك سمكة', 'عجل عجول',
  'حقنة حقن سرنجة سرنجات محقن محاقن', 'قرص أقراص حبوب حبة برشام', 'كبسولة كبسولات', 'ديدان دودة دود', 'براغيث برغوث برغش', 'لقاح تطعيم',
  'دواء أدوية علاج عقار', 'مرهم مراهم كريم دهان', 'شراب سيرب', 'محلول محاليل', 'قفاز قفازات جوانتي', 'ضمادة ضمادات شاش', 'خيط خيوط',
  'إبرة إبر', 'ميزان موازين', 'ترمومتر ثرمومتر ترموميتر', 'أكل طعام غذاء', 'قطرة قطرات نقط نقطة', 'أذن آذان', 'عين عيون', 'بودرة بودر باودر', 'حليب لبن'
]) AS words
ON CONFLICT DO NOTHING;
INSERT INTO search.synonym_words (group_id, language_code, stem, word)
SELECT DISTINCT ON (search.normalize_text(word)) md5('search.synonyms:ar:' || words)::uuid, 'ar', search.normalize_text(word), word
FROM unnest(ARRAY[
  'قطة قطط قط كاتس', 'كلب كلاب', 'حصان خيول خيل أحصنة', 'بقرة أبقار بقر ماشية مواشي', 'جاموسة جاموس', 'جمل جمال إبل', 'خروف خرفان أغنام غنم ضأن',
  'ماعز معز معزة', 'دجاج دجاجة فراخ دواجن كتاكيت', 'طيور طير عصافير عصفور', 'أرنب أرانب', 'سمك أسماك سمكة', 'عجل عجول',
  'حقنة حقن سرنجة سرنجات محقن محاقن', 'قرص أقراص حبوب حبة برشام', 'كبسولة كبسولات', 'ديدان دودة دود', 'براغيث برغوث برغش', 'لقاح تطعيم',
  'دواء أدوية علاج عقار', 'مرهم مراهم كريم دهان', 'شراب سيرب', 'محلول محاليل', 'قفاز قفازات جوانتي', 'ضمادة ضمادات شاش', 'خيط خيوط',
  'إبرة إبر', 'ميزان موازين', 'ترمومتر ثرمومتر ترموميتر', 'أكل طعام غذاء', 'قطرة قطرات نقط نقطة', 'أذن آذان', 'عين عيون', 'بودرة بودر باودر', 'حليب لبن'
]) AS words, unnest(string_to_array(words, ' ')) AS word
WHERE search.normalize_text(word) <> ''
ON CONFLICT DO NOTHING;
INSERT INTO search.synonym_groups (id, language_code)
SELECT md5('search.synonyms:en:' || words)::uuid, 'en'
FROM unnest(ARRAY[
  'cat cats feline kitten kittens', 'dog dogs canine puppy puppies', 'cattle cow cows bovine calf calves', 'sheep ewe lamb lambs ovine',
  'goat goats caprine', 'horse horses equine foal', 'poultry chicken chickens broiler broilers hen hens chick chicks', 'rabbit rabbits bunny',
  'dewormer deworming wormer worming anthelmintic', 'antibiotic antibacterial', 'bandage bandages dressing dressings gauze',
  'flea fleas tick ticks', 'ointment cream', 'tablet tablets pill pills', 'syringe syringes injection'
]) AS words
ON CONFLICT DO NOTHING;
INSERT INTO search.synonym_words (group_id, language_code, stem, word)
SELECT DISTINCT ON (search.normalize_text(word)) md5('search.synonyms:en:' || words)::uuid, 'en', search.normalize_text(word), word
FROM unnest(ARRAY[
  'cat cats feline kitten kittens', 'dog dogs canine puppy puppies', 'cattle cow cows bovine calf calves', 'sheep ewe lamb lambs ovine',
  'goat goats caprine', 'horse horses equine foal', 'poultry chicken chickens broiler broilers hen hens chick chicks', 'rabbit rabbits bunny',
  'dewormer deworming wormer worming anthelmintic', 'antibiotic antibacterial', 'bandage bandages dressing dressings gauze',
  'flea fleas tick ticks', 'ointment cream', 'tablet tablets pill pills', 'syringe syringes injection'
]) AS words, unnest(string_to_array(words, ' ')) AS word
WHERE search.normalize_text(word) <> ''
ON CONFLICT DO NOTHING;
--rollback DELETE FROM search.synonym_groups WHERE created_by IS NULL;
--rollback DELETE FROM search.stop_words WHERE created_by IS NULL;
