-- name: GMV by governorate (EGP), last 30 days
-- description: GMV and store orders of the last 30 Cairo days by the governorate orders were delivered to (ISO 3166-2 codes: EG-C is Cairo, EG-ALX Alexandria, EG-GZ Giza).
-- display: bar
-- size: 12x6
-- x: Governorate
-- y: GMV
SELECT region_code AS "Governorate", round(sum(gmv), 2) AS "GMV", sum(orders) AS "Store orders"
FROM analytics.region_sales_daily
WHERE day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
GROUP BY region_code
ORDER BY 2 DESC;
