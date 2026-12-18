--liquibase formatted sql logicalFilePath:analytics/202612181300_review_fixes.sql

--changeset claude:202612181300-1
--comment: One row per order line with its day, store, order, product and category (architecture doc, "Analytics"), so that a count of orders across several products or categories counts each order once: product_sales_daily counts orders per product and day only, and a question that sums it over products counts an order once per product. Metabase reads it like the other views.
CREATE VIEW analytics.sales_lines AS
SELECT (placed.placed_at AT TIME ZONE 'Africa/Cairo')::date AS day, placed.seller_id,
       line.order_id, line.order_line_id, line.product_id, line.category_id, line.quantity,
       line.line_total
FROM analytics.order_line_facts line
JOIN analytics.order_facts placed ON placed.order_id = line.order_id;
GRANT SELECT ON analytics.sales_lines TO analytics_rw;
GRANT SELECT ON analytics.sales_lines TO metabase;
--rollback DROP VIEW analytics.sales_lines;

--changeset claude:202612181300-2
--comment: A product's survivor_id follows the merges to the end of the chain (a survivor merged again later), so a duplicate's sales count under the product that stays. The chain is walked from the products that stand, at most 10 links; a duplicate whose survivor is not copied yet keeps the product it went into. Same columns as before, so the view keeps its grants.
CREATE OR REPLACE VIEW analytics.product_labels AS
WITH RECURSIVE survivors (product_id, survivor_id, links) AS (
  SELECT product_id, product_id, 0 FROM analytics.products WHERE merged_into_id IS NULL
  UNION ALL
  SELECT duplicate.product_id, survivor.survivor_id, survivor.links + 1
  FROM analytics.products duplicate
  JOIN survivors survivor ON duplicate.merged_into_id = survivor.product_id
  WHERE survivor.links < 10
)
SELECT p.product_id,
  coalesce(survivor.survivor_id, p.merged_into_id, p.product_id) AS survivor_id,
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
LEFT JOIN survivors survivor ON survivor.product_id = p.product_id
LEFT JOIN analytics.product_names ar ON ar.product_id = p.product_id AND ar.language_code = 'ar'
LEFT JOIN analytics.product_names en ON en.product_id = p.product_id AND en.language_code = 'en';
--rollback CREATE OR REPLACE VIEW analytics.product_labels AS
--rollback SELECT p.product_id,
--rollback   coalesce(p.merged_into_id, p.product_id) AS survivor_id,
--rollback   p.category_id,
--rollback   p.brand_id,
--rollback   p.status,
--rollback   p.deleted,
--rollback   ar.name AS name_ar,
--rollback   en.name AS name_en,
--rollback   coalesce(ar.name, en.name, (
--rollback     SELECT min(n.name) FROM analytics.product_names n WHERE n.product_id = p.product_id
--rollback   )) AS name
--rollback FROM analytics.products p
--rollback LEFT JOIN analytics.product_names ar ON ar.product_id = p.product_id AND ar.language_code = 'ar'
--rollback LEFT JOIN analytics.product_names en ON en.product_id = p.product_id AND en.language_code = 'en';

--changeset claude:202612181300-3
--comment: First touch and erasure in any order (architecture doc, "Analytics", "Identity and attribution"). user_registrations notes when a person's registration was projected and when they were erased, whichever came first making the row, so a registration projected after the erasure keeps and sends nothing. An organization made before its owner's registration was projected waits in organization_first_touch_waits; the registration settles its waits (copies the first touch, or none) and removes them, as an erasure does. Neither table holds anything about the person but the id.
CREATE TABLE analytics.user_registrations (
  user_id uuid PRIMARY KEY,
  registered_at timestamptz,
  erased_at timestamptz,
  CONSTRAINT user_registrations_known_check CHECK (registered_at IS NOT NULL OR erased_at IS NOT NULL)
);
CREATE TABLE analytics.organization_first_touch_waits (
  organization_id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX organization_first_touch_waits_owner_idx ON analytics.organization_first_touch_waits (owner_user_id);
GRANT SELECT, INSERT, UPDATE (registered_at, erased_at) ON analytics.user_registrations TO analytics_rw;
GRANT SELECT, INSERT, DELETE ON analytics.organization_first_touch_waits TO analytics_rw;
--rollback DROP TABLE analytics.organization_first_touch_waits;
--rollback DROP TABLE analytics.user_registrations;

--changeset claude:202612181300-4
--comment: The one change ever made to an archived payload is erasure's: identity.UserErased takes the first touch out of the person's identity.UserRegistered, so a replay cannot bring it back.
GRANT UPDATE (payload) ON analytics.domain_events TO analytics_rw;
--rollback REVOKE UPDATE (payload) ON analytics.domain_events FROM analytics_rw;

--changeset claude:202612181300-5 runInTransaction:false
--comment: The index erasure finds a person's archived registration by, built without locking the archive (the concurrent index pattern of the changelog lint).
SET lock_timeout = '10min';
DROP INDEX CONCURRENTLY IF EXISTS analytics.domain_events_registrations_idx;
CREATE INDEX CONCURRENTLY domain_events_registrations_idx ON analytics.domain_events (aggregate_id) WHERE event_type = 'identity.UserRegistered';
RESET lock_timeout;
--rollback DROP INDEX CONCURRENTLY IF EXISTS analytics.domain_events_registrations_idx;
