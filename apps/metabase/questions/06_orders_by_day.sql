-- name: Store orders by day
-- description: Store orders placed each Cairo day in the last 90 days, with their average value and how many buyers and stores they had.
-- display: bar
-- size: 12x6
-- x: Day
-- y: Store orders
SELECT day AS "Day",
  orders AS "Store orders",
  round(average_order_value, 2) AS "Average order value",
  buyers AS "Buyers",
  sellers AS "Stores"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 90
ORDER BY day;
