--liquibase formatted sql logicalFilePath:analytics/202612162330_metabase.sql

--changeset claude:202612162330-1
--comment: Names for the owner's dashboards: Metabase reads only views (architecture doc, "Roles"), so the store, product and category names of the read copies get views of their own. A product's survivor_id is the product a merged duplicate went into, so its sales can count under it. Names come in Arabic and English, and name is the Arabic one, else the English one, else any. No view reads another view, since Liquibase's drop-all cannot drop a view that another depends on.
CREATE VIEW analytics.seller_labels AS
SELECT s.seller_id, s.store_name, s.is_platform, s.status, s.region_code
FROM analytics.sellers s;
CREATE VIEW analytics.product_labels AS
SELECT p.product_id,
  coalesce(p.merged_into_id, p.product_id) AS survivor_id,
  p.category_id,
  p.brand_id,
  p.status,
  p.deleted,
  ar.name AS name_ar,
  en.name AS name_en,
  coalesce(ar.name, en.name, (
    SELECT min(n.name) FROM analytics.product_names n WHERE n.product_id = p.product_id
  )) AS name
FROM analytics.products p
LEFT JOIN analytics.product_names ar ON ar.product_id = p.product_id AND ar.language_code = 'ar'
LEFT JOIN analytics.product_names en ON en.product_id = p.product_id AND en.language_code = 'en';
CREATE VIEW analytics.category_labels AS
SELECT c.category_id,
  c.parent_id,
  c.deleted,
  ar.name AS name_ar,
  en.name AS name_en,
  coalesce(ar.name, en.name, (
    SELECT min(n.name) FROM analytics.category_names n WHERE n.category_id = c.category_id
  )) AS name
FROM analytics.categories c
LEFT JOIN analytics.category_names ar ON ar.category_id = c.category_id AND ar.language_code = 'ar'
LEFT JOIN analytics.category_names en ON en.category_id = c.category_id AND en.language_code = 'en';
GRANT SELECT ON analytics.seller_labels, analytics.product_labels, analytics.category_labels TO analytics_rw;
--rollback DROP VIEW analytics.category_labels;
--rollback DROP VIEW analytics.product_labels;
--rollback DROP VIEW analytics.seller_labels;

--changeset claude:202612162330-2
--comment: Metabase reads the analytics views and nothing else (architecture doc, "Roles"): no table, no other schema. A view added later gets its grant in the changeset that creates it; test/analytics/metabase.db.test.ts fails on a view metabase cannot read.
GRANT USAGE ON SCHEMA analytics TO metabase;
GRANT SELECT ON analytics.seller_daily, analytics.platform_daily, analytics.commission_monthly, analytics.settlements, analytics.product_sales_daily, analytics.region_sales_daily, analytics.order_outcomes_daily, analytics.claims_daily, analytics.buyer_months, analytics.buyer_retention, analytics.reorder_rate_monthly, analytics.product_views_daily, analytics.search_terms_daily, analytics.revenue_by_channel_monthly, analytics.seller_labels, analytics.product_labels, analytics.category_labels TO metabase;
--rollback REVOKE SELECT ON analytics.seller_daily, analytics.platform_daily, analytics.commission_monthly, analytics.settlements, analytics.product_sales_daily, analytics.region_sales_daily, analytics.order_outcomes_daily, analytics.claims_daily, analytics.buyer_months, analytics.buyer_retention, analytics.reorder_rate_monthly, analytics.product_views_daily, analytics.search_terms_daily, analytics.revenue_by_channel_monthly, analytics.seller_labels, analytics.product_labels, analytics.category_labels FROM metabase;
--rollback REVOKE USAGE ON SCHEMA analytics FROM metabase;
