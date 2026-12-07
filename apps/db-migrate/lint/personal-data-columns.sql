-- Columns whose names suggest personal data, in every module schema (architecture doc, "Data
-- protection": the personal-data registry). Each one must appear in its module's
-- personal-data.yaml, which says what erasure does to it; bin/personal-data-check.js compares the
-- two after the migrations ran. Timestamps are left out.
SELECT table_schema || '.' || table_name || '.' || column_name
FROM information_schema.columns
WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'public', 'shared', 'shared_bootstrap')
  AND table_name NOT IN ('databasechangelog', 'databasechangeloglock')
  AND column_name ~ '(^|_)(name|first_name|last_name|phone|mobile|email|address|street|city|contact|tax_number|national_id|ip|birth|password|identifier)($|_)'
  AND column_name !~ '_at$'
ORDER BY 1;
