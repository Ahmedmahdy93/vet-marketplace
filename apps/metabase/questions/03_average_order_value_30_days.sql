-- name: Average order value (EGP), last 30 days
-- description: GMV divided by the store orders placed in the last 30 Cairo days.
-- display: scalar
-- size: 6x3
SELECT round(sum(gmv) / nullif(sum(orders), 0), 2) AS "Average order value"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30;
