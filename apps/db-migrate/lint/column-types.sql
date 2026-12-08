-- Money is exact (see "Money" in the architecture doc): amounts use shared.money_amount and rates
-- shared.percent, both numeric domains. This lists every column that stores a float or a bare
-- numeric instead; the CI database job fails when it prints a row. A column that must be a
-- float, such as a sort key in the search index, goes in the exceptions list below.
SELECT table_schema || '.' || table_name || '.' || column_name || ' is ' || data_type
FROM information_schema.columns
WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'shared_bootstrap')
  AND table_name NOT LIKE 'databasechangelog%'
  AND (
    data_type IN ('money', 'real', 'double precision')
    OR (data_type = 'numeric' AND domain_name IS NULL)
  )
  -- Exceptions, one per line as 'schema.table.column':
  AND table_schema || '.' || table_name || '.' || column_name NOT IN (
    ''
  )
ORDER BY 1;
