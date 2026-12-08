--liquibase formatted sql logicalFilePath:bootstrap/202612071700_extensions_roles_schemas.sql

--changeset claude:202612071700-1
--comment: Extensions every module may use. Both are trusted, so the master role needs no superuser.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--rollback DROP EXTENSION IF EXISTS pg_trgm;
--rollback DROP EXTENSION IF EXISTS btree_gist;

--changeset claude:202612071700-2 splitStatements:false
--comment: Roles. Cluster-wide, so each is created only if missing. migrator owns the module schemas; app is the API and worker login; <module>_rw holds one module's table grants for a split-out service later. Passwords are set by the runner, not here.
CREATE SCHEMA IF NOT EXISTS shared_bootstrap;
CREATE OR REPLACE FUNCTION shared_bootstrap.ensure_role(role_name text, options text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
    EXECUTE format('CREATE ROLE %I %s', role_name, options);
  END IF;
END $$;
-- Lets a non-superuser master (like RDS) own what it creates for migrator, so CREATE SCHEMA ... AUTHORIZATION migrator works.
SET createrole_self_grant = 'set';
DO $$
BEGIN
  PERFORM shared_bootstrap.ensure_role('migrator', 'LOGIN');
  PERFORM shared_bootstrap.ensure_role('app', 'LOGIN');
  PERFORM shared_bootstrap.ensure_role('identity_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('organizations_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('sellers_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('catalog_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('offers_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('search_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('checkout_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('orders_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('payments_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('quotes_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('claims_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('commission_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('notifications_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('platform_rw', 'NOLOGIN');
  PERFORM shared_bootstrap.ensure_role('analytics_rw', 'NOLOGIN');
END $$;
-- A blocked ALTER TABLE fails fast instead of queueing traffic behind it.
ALTER ROLE migrator SET lock_timeout = '5s';
--rollback DROP FUNCTION IF EXISTS shared_bootstrap.ensure_role(text, text);
--rollback DROP SCHEMA IF EXISTS shared_bootstrap;
--rollback DROP ROLE IF EXISTS identity_rw;
--rollback DROP ROLE IF EXISTS organizations_rw;
--rollback DROP ROLE IF EXISTS sellers_rw;
--rollback DROP ROLE IF EXISTS catalog_rw;
--rollback DROP ROLE IF EXISTS offers_rw;
--rollback DROP ROLE IF EXISTS search_rw;
--rollback DROP ROLE IF EXISTS checkout_rw;
--rollback DROP ROLE IF EXISTS orders_rw;
--rollback DROP ROLE IF EXISTS payments_rw;
--rollback DROP ROLE IF EXISTS quotes_rw;
--rollback DROP ROLE IF EXISTS claims_rw;
--rollback DROP ROLE IF EXISTS commission_rw;
--rollback DROP ROLE IF EXISTS notifications_rw;
--rollback DROP ROLE IF EXISTS platform_rw;
--rollback DROP ROLE IF EXISTS analytics_rw;
--rollback DROP ROLE IF EXISTS app;
--rollback DROP ROLE IF EXISTS migrator;

--changeset claude:202612071700-3
--comment: One schema per module, owned by migrator, plus the shared schema that holds only types. app reaches every schema inside the monolith; each <module>_rw sees one.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA IF NOT EXISTS shared AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS identity AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS organizations AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS sellers AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS catalog AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS offers AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS search AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS checkout AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS orders AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS payments AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS quotes AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS claims AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS commission AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS notifications AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS platform AUTHORIZATION migrator;
CREATE SCHEMA IF NOT EXISTS analytics AUTHORIZATION migrator;
GRANT USAGE ON SCHEMA shared TO app;
GRANT USAGE ON SCHEMA identity TO identity_rw;
GRANT USAGE ON SCHEMA organizations TO organizations_rw;
GRANT USAGE ON SCHEMA sellers TO sellers_rw;
GRANT USAGE ON SCHEMA catalog TO catalog_rw;
GRANT USAGE ON SCHEMA offers TO offers_rw;
GRANT USAGE ON SCHEMA search TO search_rw;
GRANT USAGE ON SCHEMA checkout TO checkout_rw;
GRANT USAGE ON SCHEMA orders TO orders_rw;
GRANT USAGE ON SCHEMA payments TO payments_rw;
GRANT USAGE ON SCHEMA quotes TO quotes_rw;
GRANT USAGE ON SCHEMA claims TO claims_rw;
GRANT USAGE ON SCHEMA commission TO commission_rw;
GRANT USAGE ON SCHEMA notifications TO notifications_rw;
GRANT USAGE ON SCHEMA platform TO platform_rw;
GRANT USAGE ON SCHEMA analytics TO analytics_rw;
GRANT identity_rw TO app;
GRANT organizations_rw TO app;
GRANT sellers_rw TO app;
GRANT catalog_rw TO app;
GRANT offers_rw TO app;
GRANT search_rw TO app;
GRANT checkout_rw TO app;
GRANT orders_rw TO app;
GRANT payments_rw TO app;
GRANT quotes_rw TO app;
GRANT claims_rw TO app;
GRANT commission_rw TO app;
GRANT notifications_rw TO app;
GRANT platform_rw TO app;
GRANT analytics_rw TO app;
--rollback REVOKE USAGE ON SCHEMA shared FROM app;
--rollback DROP SCHEMA IF EXISTS identity;
--rollback DROP SCHEMA IF EXISTS organizations;
--rollback DROP SCHEMA IF EXISTS sellers;
--rollback DROP SCHEMA IF EXISTS catalog;
--rollback DROP SCHEMA IF EXISTS offers;
--rollback DROP SCHEMA IF EXISTS search;
--rollback DROP SCHEMA IF EXISTS checkout;
--rollback DROP SCHEMA IF EXISTS orders;
--rollback DROP SCHEMA IF EXISTS payments;
--rollback DROP SCHEMA IF EXISTS quotes;
--rollback DROP SCHEMA IF EXISTS claims;
--rollback DROP SCHEMA IF EXISTS commission;
--rollback DROP SCHEMA IF EXISTS notifications;
--rollback DROP SCHEMA IF EXISTS platform;
--rollback DROP SCHEMA IF EXISTS analytics;
--rollback DROP SCHEMA IF EXISTS shared;
--rollback GRANT CREATE ON SCHEMA public TO PUBLIC;

--changeset claude:202612071700-4
--comment: Shared money domains (see Money in the architecture doc): amounts with 5 decimals, rates 0 to 100 with 2 decimals. Only Money and Percent in code create these values.
CREATE DOMAIN shared.money_amount AS numeric(20,5);
CREATE DOMAIN shared.percent AS numeric(5,2) CHECK (VALUE >= 0 AND VALUE <= 100);
GRANT USAGE ON DOMAIN shared.money_amount TO app;
GRANT USAGE ON DOMAIN shared.percent TO app;
--rollback DROP DOMAIN shared.percent;
--rollback DROP DOMAIN shared.money_amount;
