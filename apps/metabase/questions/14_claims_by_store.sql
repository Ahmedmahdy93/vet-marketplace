-- name: Claims by store, last 30 days
-- description: Claims opened in the last 30 Cairo days per store and kind, how they were answered, and the refunds (EGP) that stood.
-- display: table
-- size: 24x6
SELECT store.store_name AS "Store",
  claim.kind AS "Kind",
  sum(claim.claims) AS "Claims",
  sum(claim.packs) AS "Packs",
  sum(claim.refunds) AS "Refunds",
  sum(claim.replacements) AS "Replacements",
  sum(claim.rejections) AS "Rejections",
  sum(claim.disputed) AS "Disputed",
  sum(claim.decided_by_staff) AS "Decided by staff",
  round(sum(claim.refunded), 2) AS "Refunded"
FROM analytics.claims_daily claim
LEFT JOIN analytics.seller_labels store ON store.seller_id = claim.seller_id
WHERE claim.day > (now() AT TIME ZONE 'Africa/Cairo')::date - 30
GROUP BY store.store_name, claim.kind
ORDER BY 3 DESC, 1, 2;
