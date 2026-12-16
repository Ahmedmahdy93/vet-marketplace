-- name: Searches that found nothing, last 30 days
-- description: Terms that found no product in the last 30 Cairo days: products to add, or synonyms to teach the search.
-- display: table
-- size: 12x8
SELECT term AS "Term",
  language_code AS "Language",
  sum(zero_result_searches) AS "Found nothing",
  sum(searches) AS "Searches"
FROM analytics.search_terms_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
GROUP BY term, language_code
HAVING sum(zero_result_searches) > 0
ORDER BY 3 DESC, 1
LIMIT 50;
