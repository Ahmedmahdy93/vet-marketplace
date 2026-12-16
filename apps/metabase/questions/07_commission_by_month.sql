-- name: Commission earned by month (EGP)
-- description: Commission on the lines of the store orders closed in each Cairo month, plus that month's statement adjustments (claim refunds and corrections; carried credit left out), every store together, the last 12 months.
-- display: bar
-- size: 12x6
-- x: Month
-- y: Commission earned
SELECT to_char(month, 'YYYY-MM') AS "Month",
  round(sum(closed_commission), 2) AS "Commission on closed orders",
  round(sum(adjustments), 2) AS "Adjustments",
  round(sum(commission_earned), 2) AS "Commission earned"
FROM analytics.commission_monthly
WHERE month > date_trunc('month', (now() AT TIME ZONE 'Africa/Cairo')::date)::date - interval '12 months'
GROUP BY month
ORDER BY month;
