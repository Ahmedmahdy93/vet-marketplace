-- name: Top search terms, last 30 days
-- description: What buyers searched for most in the last 30 Cairo days (first pages only, scrubbed of phone numbers and emails), with how often nothing was found.
-- display: table
-- size: 12x8
SELECT term AS "Term",
  language_code AS "Language",
  sum(searches) AS "Searches",
  sum(zero_result_searches) AS "Found nothing"
FROM analytics.search_terms_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
GROUP BY term, language_code
ORDER BY 3 DESC, 1
LIMIT 50;
