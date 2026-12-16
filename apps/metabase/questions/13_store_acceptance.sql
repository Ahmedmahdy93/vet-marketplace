-- name: Stores: acceptance time and outcomes, last 30 days
-- description: Per store, the orders placed in the last 30 Cairo days, the average minutes to accept one, and how many were rejected, cancelled (by whom) or failed delivery.
-- display: table
-- size: 24x8
SELECT store.store_name AS "Store",
  sum(outcome.orders) AS "Store orders",
  round(sum(outcome.acceptance_minutes)::numeric / nullif(sum(outcome.accepted), 0)) AS "Average minutes to accept",
  sum(outcome.accepted) AS "Accepted",
  sum(outcome.rejected) AS "Rejected",
  sum(outcome.cancelled_by_buyer) AS "Cancelled by buyer",
  sum(outcome.cancelled_by_seller) AS "Cancelled by store",
  sum(outcome.cancelled_by_staff) AS "Cancelled by staff",
  sum(outcome.delivery_failed) AS "Delivery failed"
FROM analytics.order_outcomes_daily outcome
LEFT JOIN analytics.seller_labels store ON store.seller_id = outcome.seller_id
WHERE outcome.day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
GROUP BY store.store_name
ORDER BY 2 DESC, 1;
