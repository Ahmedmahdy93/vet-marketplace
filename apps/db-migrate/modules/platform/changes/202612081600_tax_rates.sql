--liquibase formatted sql logicalFilePath:platform/202612081600_tax_rates.sql

--changeset claude:202612081600-1
--comment: VAT rates per tax category (see "VAT" in the architecture doc): Catalog gives each product a tax category, this holds the dated percent for each one, and Checkout copies the percent of the order's day onto every line. The periods of one category never overlap and the current one has no end; staff add a rate from a date, which ends the open period. Rows are never deleted, so an old order's rate can always be explained.
CREATE TABLE platform.tax_rates (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  tax_category text NOT NULL,
  vat_percent shared.percent NOT NULL,
  starts_at date NOT NULL,
  ends_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  CONSTRAINT tax_rates_tax_category_check CHECK (tax_category IN ('standard', 'exempt', 'reduced')),
  CONSTRAINT tax_rates_period_check CHECK (ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT tax_rates_no_overlap EXCLUDE USING gist (tax_category WITH =, daterange(starts_at, ends_at, '[)') WITH &&)
);
GRANT SELECT, INSERT, UPDATE (ends_at) ON platform.tax_rates TO platform_rw;
--rollback DROP TABLE platform.tax_rates;

--changeset claude:202612081600-2
--comment: The launch rates, to confirm with the accountant: 14% standard (Egypt's rate since 1 July 2017), 0% for exempt goods (vaccines, serums and drugs, and fodder other than cat, dog and ornamental fish food) and 5% for the equipment the law lists. Only inserted; the rates staff add later are kept.
INSERT INTO platform.tax_rates (tax_category, vat_percent, starts_at)
SELECT v.tax_category, v.vat_percent, DATE '2017-07-01'
FROM (VALUES ('standard', 14.00), ('exempt', 0.00), ('reduced', 5.00)) AS v (tax_category, vat_percent)
WHERE NOT EXISTS (SELECT 1 FROM platform.tax_rates t WHERE t.tax_category = v.tax_category);
--rollback DELETE FROM platform.tax_rates WHERE starts_at = DATE '2017-07-01' AND created_by IS NULL;
