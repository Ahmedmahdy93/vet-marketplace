-- name: Top products, last 30 days
-- description: The 20 products with the most GMV (EGP) in the last 30 Cairo days, every store together; a merged duplicate counts under the product that stays, and an order with both counts once. Page views are of the product's page in the same days.
-- display: table
-- size: 12x8
WITH sold AS (
  SELECT label.survivor_id AS product_id,
    count(DISTINCT sales.order_id) AS orders,
    sum(sales.quantity) AS packs,
    sum(sales.line_total) AS gmv
  FROM analytics.sales_lines sales
  JOIN analytics.product_labels label ON label.product_id = sales.product_id
  WHERE sales.day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
  GROUP BY label.survivor_id
), seen AS (
  SELECT label.survivor_id AS product_id, sum(page.views) AS views
  FROM analytics.product_views_daily page
  JOIN analytics.product_labels label ON label.product_id = page.product_id
  WHERE page.day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
  GROUP BY label.survivor_id
)
SELECT product.name AS "Product",
  sold.orders AS "Store orders",
  sold.packs AS "Packs",
  round(sold.gmv, 2) AS "GMV",
  coalesce(seen.views, 0) AS "Page views"
FROM sold
JOIN analytics.product_labels product ON product.product_id = sold.product_id
LEFT JOIN seen ON seen.product_id = sold.product_id
ORDER BY sold.gmv DESC, product.name
LIMIT 20;
