-- name: GMV and net sales by day (EGP)
-- description: GMV on the day store orders were placed and net sales on the day they closed, the last 90 Cairo days.
-- display: line
-- size: 12x6
-- x: Day
-- y: GMV, Net sales
SELECT day AS "Day", round(gmv, 2) AS "GMV", round(net_sales, 2) AS "Net sales"
FROM analytics.platform_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 90
ORDER BY day;
