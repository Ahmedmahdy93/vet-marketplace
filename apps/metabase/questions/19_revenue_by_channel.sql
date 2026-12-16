-- name: GMV by channel (EGP), last 12 months
-- description: GMV by where each buyer organization's owner first came from (the first touch, kept only with analytics consent): source, medium and campaign, or (unknown).
-- display: table
-- size: 24x6
SELECT source AS "Source",
  medium AS "Medium",
  campaign AS "Campaign",
  sum(orders) AS "Store orders",
  round(sum(gmv), 2) AS "GMV"
FROM analytics.revenue_by_channel_monthly
WHERE month > date_trunc('month', (now() AT TIME ZONE 'Africa/Cairo')::date)::date - interval '12 months'
GROUP BY source, medium, campaign
ORDER BY 5 DESC, 1, 2, 3;
