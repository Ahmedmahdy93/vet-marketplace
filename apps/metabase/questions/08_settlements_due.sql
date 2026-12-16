-- name: Settlements due and overdue (EGP)
-- description: Every statement with something left to pay, overdue first, then by due date.
-- display: table
-- size: 12x6
SELECT store.store_name AS "Store",
  to_char(statement.month, 'YYYY-MM') AS "Month",
  to_char(statement.due_date, 'YYYY-MM-DD') AS "Due",
  CASE WHEN statement.overdue THEN 'overdue' ELSE '' END AS "Overdue",
  round(statement.total_due, 2) AS "Total due",
  round(statement.paid_total, 2) AS "Paid",
  round(statement.balance, 2) AS "Balance"
FROM analytics.settlements statement
LEFT JOIN analytics.seller_labels store ON store.seller_id = statement.seller_id
WHERE statement.status = 'open' AND statement.balance > 0
ORDER BY statement.overdue DESC, statement.due_date, store.store_name;
