-- name: Rejections, cancellations and failed deliveries by week
-- description: Of the store orders placed each week (Monday to Sunday, Cairo days) in the last 13 weeks, how many were rejected, cancelled or failed delivery.
-- display: line
-- size: 12x6
-- x: Week
-- y: Rejected, Cancelled, Delivery failed
SELECT date_trunc('week', day)::date AS "Week",
  sum(orders) AS "Store orders",
  sum(rejected) AS "Rejected",
  sum(cancelled) AS "Cancelled",
  sum(delivery_failed) AS "Delivery failed"
FROM analytics.order_outcomes_daily
WHERE day >= date_trunc('week', (now() AT TIME ZONE 'Africa/Cairo')::date)::date - 84
GROUP BY 1
ORDER BY 1;
