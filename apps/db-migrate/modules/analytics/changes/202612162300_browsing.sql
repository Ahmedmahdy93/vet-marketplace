--liquibase formatted sql logicalFilePath:analytics/202612162300_browsing.sql

--changeset claude:202612162300-1
--comment: Product page views per Cairo day (architecture doc, "Analytics": two counters keep no personal data, so they run before consent). POST /v1/product-views adds to a counter in Redis; every five minutes the worker job analytics.views_flush seals each day's counter under a flush id and adds it here in one transaction with the flush's view_flushes row, so a flush retried after a crash adds nothing twice. Only products the analytics read copy knows are counted; the rest are kept as dropped_views on the flush. view_flushes rows are deleted after 7 days, when no sealed counter can still be waiting.
CREATE TABLE analytics.product_view_counts (
  day date NOT NULL,
  product_id uuid NOT NULL,
  views bigint NOT NULL,
  CONSTRAINT product_view_counts_pkey PRIMARY KEY (day, product_id),
  CONSTRAINT product_view_counts_views_check CHECK (views > 0)
);
CREATE INDEX product_view_counts_product_idx ON analytics.product_view_counts (product_id, day);
CREATE TABLE analytics.view_flushes (
  flush_id uuid PRIMARY KEY,
  day date NOT NULL,
  products integer NOT NULL,
  views bigint NOT NULL,
  dropped_views bigint NOT NULL,
  flushed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT view_flushes_counts_check CHECK (products >= 0 AND views >= 0 AND dropped_views >= 0)
);
CREATE INDEX view_flushes_flushed_at_idx ON analytics.view_flushes (flushed_at);
GRANT SELECT, INSERT, UPDATE (views) ON analytics.product_view_counts TO analytics_rw;
GRANT SELECT, INSERT, DELETE ON analytics.view_flushes TO analytics_rw;
--rollback DROP TABLE analytics.view_flushes;
--rollback DROP TABLE analytics.product_view_counts;

--changeset claude:202612162300-2
--comment: Searches per Cairo day, language and term (architecture doc, "Analytics"), counted by the analytics consumer from search.SearchPerformed, a transient event without actor or session, as it arrives: the first page of each search counts once, and zero_result_searches counts those that found nothing. Terms are scrubbed (trimmed, lower-cased, Arabic letter forms unified; none over 100 characters or holding an email, a phone number or a long run of digits that is not a barcode).
CREATE TABLE analytics.search_term_counts (
  day date NOT NULL,
  language_code text NOT NULL,
  term text NOT NULL,
  searches integer NOT NULL,
  zero_result_searches integer NOT NULL,
  CONSTRAINT search_term_counts_pkey PRIMARY KEY (day, language_code, term),
  CONSTRAINT search_term_counts_term_check CHECK (char_length(term) BETWEEN 1 AND 100),
  CONSTRAINT search_term_counts_counts_check CHECK (searches >= 1 AND zero_result_searches BETWEEN 0 AND searches)
);
GRANT SELECT, INSERT, UPDATE (searches, zero_result_searches) ON analytics.search_term_counts TO analytics_rw;
--rollback DROP TABLE analytics.search_term_counts;

--changeset claude:202612162300-3
--comment: First-touch attribution (architecture doc, "Analytics", "Identity and attribution"): where a person first came from (UTM source, medium and campaign and the referring domain, scrubbed), as identity.UserRegistered carried it from the web app's first-party cookie, which exists only once the visitor accepted analytics. All four empty is a direct visit; no row means nothing was sent. A buyer organization takes its owner's first touch when organizations.OrganizationCreated arrives, so revenue by channel counts organizations, which order through several accounts. A person's row is deleted when identity.UserErased arrives; an organization's row names no person.
CREATE TABLE analytics.user_first_touch (
  user_id uuid PRIMARY KEY,
  source text,
  medium text,
  campaign text,
  referrer_domain text,
  registered_at timestamptz NOT NULL,
  CONSTRAINT user_first_touch_values_check CHECK (char_length(source) <= 100 AND char_length(medium) <= 100 AND char_length(campaign) <= 100 AND char_length(referrer_domain) <= 253)
);
CREATE TABLE analytics.organization_first_touch (
  organization_id uuid PRIMARY KEY,
  source text,
  medium text,
  campaign text,
  referrer_domain text,
  created_at timestamptz NOT NULL,
  CONSTRAINT organization_first_touch_values_check CHECK (char_length(source) <= 100 AND char_length(medium) <= 100 AND char_length(campaign) <= 100 AND char_length(referrer_domain) <= 253)
);
GRANT SELECT, INSERT, DELETE ON analytics.user_first_touch TO analytics_rw;
GRANT SELECT, INSERT ON analytics.organization_first_touch TO analytics_rw;
--rollback DROP TABLE analytics.organization_first_touch;
--rollback DROP TABLE analytics.user_first_touch;

--changeset claude:202612162300-4
--comment: The server events PostHog receives (architecture doc, "Analytics": orders reach PostHog only as server events, without amounts, and the sink asks Identity before each one). The projector adds a row in the projection's transaction for identity.UserRegistered (user_registered), checkout.CheckoutCompleted (checkout_completed) and quotes.QuoteAccepted (quote_accepted), keyed by the domain event's id, which PostHog also receives as the event's uuid so a resend is dropped there; identity.UserErased adds a delete_person row (the person and their events) and skips the person's rows still pending. The worker job analytics.sink sends pending rows outside any transaction, oldest first: a person without analytics consent is skipped, a request PostHog refuses (400, 413, 422) fails for good, and any other failure waits until next_attempt_at (5 s doubling to 30 min) and ends the run, since PostHog is likely down. Properties hold ids, codes and counts only. Rows no longer pending are deleted after 30 days.
CREATE TABLE analytics.sink_events (
  event_id uuid PRIMARY KEY,
  kind text NOT NULL,
  posthog_event text,
  distinct_id uuid NOT NULL,
  properties jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts smallint NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error text,
  skip_reason text,
  finished_at timestamptz,
  CONSTRAINT sink_events_kind_check CHECK (kind IN ('capture', 'delete_person')),
  CONSTRAINT sink_events_posthog_event_check CHECK ((kind = 'capture') = (posthog_event IS NOT NULL)),
  CONSTRAINT sink_events_status_check CHECK (status IN ('pending', 'sent', 'skipped', 'failed')),
  CONSTRAINT sink_events_skip_reason_check CHECK ((status = 'skipped') = (skip_reason IS NOT NULL)),
  CONSTRAINT sink_events_skip_reason_values_check CHECK (skip_reason IN ('no_consent', 'erased', 'sink_off')),
  CONSTRAINT sink_events_attempts_check CHECK (attempts >= 0),
  CONSTRAINT sink_events_last_error_check CHECK (char_length(last_error) <= 2000),
  CONSTRAINT sink_events_finished_check CHECK ((status = 'pending') = (finished_at IS NULL))
);
CREATE INDEX sink_events_pending_idx ON analytics.sink_events (occurred_at, event_id) WHERE status = 'pending';
CREATE INDEX sink_events_pending_person_idx ON analytics.sink_events (distinct_id) WHERE status = 'pending';
CREATE INDEX sink_events_finished_at_idx ON analytics.sink_events (finished_at) WHERE finished_at IS NOT NULL;
GRANT SELECT, INSERT, UPDATE (status, attempts, next_attempt_at, last_error, skip_reason, finished_at), DELETE ON analytics.sink_events TO analytics_rw;
--rollback DROP TABLE analytics.sink_events;

--changeset claude:202612162300-5
--comment: The metrics of browsing and attribution, under the rules of the other metric views (Cairo days and months, columns only added, no view reading another). product_views_daily and search_terms_daily expose the counters; revenue_by_channel_monthly sums the lines of placed orders (GMV, without delivery fees) by the month placed and the buyer organization's first touch: source falls back to the referring domain (medium referral) and to (direct), and an organization without a first touch counts as (unknown).
CREATE VIEW analytics.product_views_daily AS
SELECT day, product_id, views
FROM analytics.product_view_counts;
CREATE VIEW analytics.search_terms_daily AS
SELECT day, language_code, term, searches, zero_result_searches
FROM analytics.search_term_counts;
CREATE VIEW analytics.revenue_by_channel_monthly AS
SELECT date_trunc('month', placed.placed_at AT TIME ZONE 'Africa/Cairo')::date AS month,
       CASE WHEN touch.organization_id IS NULL THEN '(unknown)'
            ELSE coalesce(touch.source, touch.referrer_domain, '(direct)') END AS source,
       CASE WHEN touch.organization_id IS NULL THEN '(unknown)'
            WHEN touch.medium IS NOT NULL THEN touch.medium
            WHEN touch.source IS NULL AND touch.referrer_domain IS NOT NULL THEN 'referral'
            ELSE '(none)' END AS medium,
       coalesce(touch.campaign, '(none)') AS campaign,
       count(*)::integer AS orders,
       count(DISTINCT placed.organization_id)::integer AS buyers,
       sum(placed.lines_total)::shared.money_amount AS gmv
FROM analytics.order_facts placed
LEFT JOIN analytics.organization_first_touch touch ON touch.organization_id = placed.organization_id
GROUP BY 1, 2, 3, 4;
GRANT SELECT ON analytics.product_views_daily, analytics.search_terms_daily, analytics.revenue_by_channel_monthly TO analytics_rw;
--rollback DROP VIEW analytics.revenue_by_channel_monthly;
--rollback DROP VIEW analytics.search_terms_daily;
--rollback DROP VIEW analytics.product_views_daily;

--changeset claude:202612162300-6
--comment: processed_events gets a row for every event Analytics receives, every search included, and is needed only while a delivery can still repeat (BullMQ retries for about 40 minutes and keeps failed jobs 30 days), so the retention job (analytics.retention) deletes rows older than 35 days.
GRANT DELETE ON analytics.processed_events TO analytics_rw;
--rollback REVOKE DELETE ON analytics.processed_events FROM analytics_rw;

--changeset claude:202612162300-7 runInTransaction:false
--comment: The index the retention job deletes old processed_events rows by, built without locking the table (the concurrent index pattern of the changelog lint).
SET lock_timeout = '10min';
DROP INDEX CONCURRENTLY IF EXISTS analytics.processed_events_processed_at_idx;
CREATE INDEX CONCURRENTLY processed_events_processed_at_idx ON analytics.processed_events (processed_at);
RESET lock_timeout;
--rollback DROP INDEX CONCURRENTLY IF EXISTS analytics.processed_events_processed_at_idx;
