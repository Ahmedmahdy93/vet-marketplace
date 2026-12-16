-- name: Store orders, last 30 days
-- description: Store orders placed in the last 30 Cairo days (a checkout with two stores is two orders).
-- display: scalar
-- size: 6x3
SELECT coalesce(sum(orders), 0) AS "Store orders"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30;
