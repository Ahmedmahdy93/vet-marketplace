-- name: GMV by category (EGP), last 30 days
-- description: GMV of the last 30 Cairo days by the category each line had when it was ordered.
-- display: row
-- size: 12x8
-- x: Category
-- y: GMV
SELECT coalesce(category.name, '(no category)') AS "Category",
  round(sum(sales.gmv), 2) AS "GMV",
  sum(sales.orders) AS "Store orders"
FROM analytics.product_sales_daily sales
LEFT JOIN analytics.category_labels category ON category.category_id = sales.category_id
WHERE sales.day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
GROUP BY 1
ORDER BY 2 DESC
LIMIT 15;
