-- name: Buyer retention by first month
-- description: Of the buyer organizations whose first order was in each Cairo month, how many ordered again 1, 2, 3 and 6 months later (a clinic ordering through several staff accounts counts once).
-- display: table
-- size: 12x6
SELECT to_char(first_month, 'YYYY-MM') AS "First order",
  count(*) FILTER (WHERE months_since_first = 0) AS "Buyers",
  count(*) FILTER (WHERE months_since_first = 1) AS "Month 1",
  count(*) FILTER (WHERE months_since_first = 2) AS "Month 2",
  count(*) FILTER (WHERE months_since_first = 3) AS "Month 3",
  count(*) FILTER (WHERE months_since_first = 6) AS "Month 6"
FROM analytics.buyer_retention
WHERE first_month > date_trunc('month', (now() AT TIME ZONE 'Africa/Cairo')::date)::date - interval '12 months'
GROUP BY first_month
ORDER BY first_month;
