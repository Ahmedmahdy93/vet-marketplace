-- name: GMV (EGP), last 30 days
-- description: The value of the lines of every store order placed in the last 30 Cairo days, today included, without delivery fees and whatever became of the orders.
-- display: scalar
-- size: 6x3
SELECT round(coalesce(sum(gmv), 0), 2) AS "GMV"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30;
