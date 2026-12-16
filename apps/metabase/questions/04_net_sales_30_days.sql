-- name: Net sales (EGP), last 30 days
-- description: The lines of the store orders closed in the last 30 Cairo days (delivered and past the claim window).
-- display: scalar
-- size: 6x3
SELECT round(coalesce(sum(net_sales), 0), 2) AS "Net sales"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30;
