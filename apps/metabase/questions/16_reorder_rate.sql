-- name: Reorder rate by month (%)
-- description: Of the buyer organizations that ordered in each Cairo month, the percent that had ordered in an earlier month.
-- display: line
-- size: 12x6
-- x: Month
-- y: Reorder rate
SELECT to_char(month, 'YYYY-MM') AS "Month",
  buyers AS "Buyers",
  returning_buyers AS "Returning buyers",
  reorder_percent AS "Reorder rate"
FROM analytics.reorder_rate_monthly
WHERE month > date_trunc('month', (now() AT TIME ZONE 'Africa/Cairo')::date)::date - interval '12 months'
ORDER BY month;
