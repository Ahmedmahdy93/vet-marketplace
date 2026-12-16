--liquibase formatted sql logicalFilePath:bootstrap/202612162330_metabase.sql

--changeset claude:202612162330-1 splitStatements:false
--comment: Metabase's login (architecture doc, "Roles"). It owns the metabase database, where Metabase keeps its own questions and users, and reads only the analytics views, which the analytics changelog grants it. The runner sets its password like the others.
-- Lets a non-superuser master (like RDS) make metabase the owner of the database below and then
-- manage that database's rights, which takes metabase's own privileges.
SET createrole_self_grant = 'set, inherit';
DO $$
BEGIN
  PERFORM shared_bootstrap.ensure_role('metabase', 'LOGIN');
END $$;
--rollback DROP ROLE IF EXISTS metabase;

--changeset claude:202612162330-2 runInTransaction:false
--preconditions onFail:MARK_RAN
--precondition-sql-check expectedResult:0 SELECT count(*) FROM pg_database WHERE datname = 'metabase'
--comment: Metabase's own settings database on the same server (architecture doc, "Infrastructure"). CREATE DATABASE cannot run in a transaction, and a database that exists already is kept. Only metabase may connect to it.
CREATE DATABASE metabase OWNER metabase;
REVOKE CONNECT, TEMPORARY ON DATABASE metabase FROM PUBLIC;
--rollback DROP DATABASE IF EXISTS metabase;

--changeset claude:202612162330-3 splitStatements:false
--comment: In the store's own database Metabase only reads, and a question stops after 30 seconds (architecture doc, "Roles"). Its settings database keeps PostgreSQL's defaults, since Metabase migrates it on upgrades. The settings live in the catalog, so the read replica has them too.
DO $$
BEGIN
  EXECUTE format('ALTER ROLE metabase IN DATABASE %I SET statement_timeout = %L', current_database(), '30s');
  EXECUTE format('ALTER ROLE metabase IN DATABASE %I SET default_transaction_read_only = %L', current_database(), 'on');
  EXECUTE format('ALTER ROLE metabase IN DATABASE %I SET idle_in_transaction_session_timeout = %L', current_database(), '60s');
END $$;
--rollback DO $$ BEGIN EXECUTE format('ALTER ROLE metabase IN DATABASE %I RESET ALL', current_database()); END $$;
