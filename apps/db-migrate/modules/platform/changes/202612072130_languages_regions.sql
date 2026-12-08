--liquibase formatted sql logicalFilePath:platform/202612072130_languages_regions.sql

--changeset claude:202612072130-1
--comment: The platform's languages (see "Multilingual data" in the architecture doc): rows, never columns. Arabic is the default and both are required before a product is published. Reference data: inserted once, then edited by staff.
CREATE TABLE platform.languages (
  code text PRIMARY KEY,
  native_name text NOT NULL,
  direction text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  required_for_publish boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  sort_order integer NOT NULL DEFAULT 0,
  CONSTRAINT languages_code_check CHECK (code ~ '^[a-z]{2}$'),
  CONSTRAINT languages_direction_check CHECK (direction IN ('rtl', 'ltr')),
  CONSTRAINT languages_status_check CHECK (status IN ('active', 'inactive'))
);
CREATE UNIQUE INDEX languages_default_key ON platform.languages (is_default) WHERE is_default;
GRANT SELECT, UPDATE (native_name, required_for_publish, status, sort_order) ON platform.languages TO platform_rw;
INSERT INTO platform.languages (code, native_name, direction, is_default, required_for_publish, sort_order) VALUES
  ('ar', 'العربية', 'rtl', true, true, 0),
  ('en', 'English', 'ltr', false, true, 1)
ON CONFLICT (code) DO NOTHING;
--rollback DROP TABLE platform.languages;

--changeset claude:202612072130-2
--comment: Egypt's 27 governorates by ISO 3166-2 code, with one name per language (see "Core tables"). A retired code stays, inactive, because addresses point at it. Staff edit names; codes come only from changesets.
CREATE TABLE platform.regions (
  code text PRIMARY KEY,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT regions_code_check CHECK (code ~ '^EG-[A-Z]{1,3}$')
);
CREATE TABLE platform.region_translations (
  region_code text NOT NULL REFERENCES platform.regions (code),
  language_code text NOT NULL REFERENCES platform.languages (code),
  name text NOT NULL,
  CONSTRAINT region_translations_pkey PRIMARY KEY (region_code, language_code),
  CONSTRAINT region_translations_name_check CHECK (length(name) BETWEEN 1 AND 80)
);
GRANT SELECT, UPDATE (is_active) ON platform.regions TO platform_rw;
GRANT SELECT, UPDATE (name) ON platform.region_translations TO platform_rw;
INSERT INTO platform.regions (code) VALUES
  ('EG-C'),
  ('EG-GZ'),
  ('EG-ALX'),
  ('EG-ASN'),
  ('EG-AST'),
  ('EG-BH'),
  ('EG-BNS'),
  ('EG-DK'),
  ('EG-DT'),
  ('EG-FYM'),
  ('EG-GH'),
  ('EG-IS'),
  ('EG-KFS'),
  ('EG-LX'),
  ('EG-MT'),
  ('EG-MN'),
  ('EG-MNF'),
  ('EG-WAD'),
  ('EG-SIN'),
  ('EG-PTS'),
  ('EG-KB'),
  ('EG-KN'),
  ('EG-BA'),
  ('EG-SHR'),
  ('EG-SHG'),
  ('EG-JS'),
  ('EG-SUZ')
ON CONFLICT (code) DO NOTHING;
INSERT INTO platform.region_translations (region_code, language_code, name) VALUES
  ('EG-C', 'ar', 'القاهرة'),
  ('EG-C', 'en', 'Cairo'),
  ('EG-GZ', 'ar', 'الجيزة'),
  ('EG-GZ', 'en', 'Giza'),
  ('EG-ALX', 'ar', 'الإسكندرية'),
  ('EG-ALX', 'en', 'Alexandria'),
  ('EG-ASN', 'ar', 'أسوان'),
  ('EG-ASN', 'en', 'Aswan'),
  ('EG-AST', 'ar', 'أسيوط'),
  ('EG-AST', 'en', 'Asyut'),
  ('EG-BH', 'ar', 'البحيرة'),
  ('EG-BH', 'en', 'Beheira'),
  ('EG-BNS', 'ar', 'بني سويف'),
  ('EG-BNS', 'en', 'Beni Suef'),
  ('EG-DK', 'ar', 'الدقهلية'),
  ('EG-DK', 'en', 'Dakahlia'),
  ('EG-DT', 'ar', 'دمياط'),
  ('EG-DT', 'en', 'Damietta'),
  ('EG-FYM', 'ar', 'الفيوم'),
  ('EG-FYM', 'en', 'Faiyum'),
  ('EG-GH', 'ar', 'الغربية'),
  ('EG-GH', 'en', 'Gharbia'),
  ('EG-IS', 'ar', 'الإسماعيلية'),
  ('EG-IS', 'en', 'Ismailia'),
  ('EG-KFS', 'ar', 'كفر الشيخ'),
  ('EG-KFS', 'en', 'Kafr El Sheikh'),
  ('EG-LX', 'ar', 'الأقصر'),
  ('EG-LX', 'en', 'Luxor'),
  ('EG-MT', 'ar', 'مطروح'),
  ('EG-MT', 'en', 'Matrouh'),
  ('EG-MN', 'ar', 'المنيا'),
  ('EG-MN', 'en', 'Minya'),
  ('EG-MNF', 'ar', 'المنوفية'),
  ('EG-MNF', 'en', 'Monufia'),
  ('EG-WAD', 'ar', 'الوادي الجديد'),
  ('EG-WAD', 'en', 'New Valley'),
  ('EG-SIN', 'ar', 'شمال سيناء'),
  ('EG-SIN', 'en', 'North Sinai'),
  ('EG-PTS', 'ar', 'بورسعيد'),
  ('EG-PTS', 'en', 'Port Said'),
  ('EG-KB', 'ar', 'القليوبية'),
  ('EG-KB', 'en', 'Qalyubia'),
  ('EG-KN', 'ar', 'قنا'),
  ('EG-KN', 'en', 'Qena'),
  ('EG-BA', 'ar', 'البحر الأحمر'),
  ('EG-BA', 'en', 'Red Sea'),
  ('EG-SHR', 'ar', 'الشرقية'),
  ('EG-SHR', 'en', 'Sharqia'),
  ('EG-SHG', 'ar', 'سوهاج'),
  ('EG-SHG', 'en', 'Sohag'),
  ('EG-JS', 'ar', 'جنوب سيناء'),
  ('EG-JS', 'en', 'South Sinai'),
  ('EG-SUZ', 'ar', 'السويس'),
  ('EG-SUZ', 'en', 'Suez')
ON CONFLICT (region_code, language_code) DO NOTHING;
--rollback DROP TABLE platform.region_translations;
--rollback DROP TABLE platform.regions;
