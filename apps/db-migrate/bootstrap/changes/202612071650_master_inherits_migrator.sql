--liquibase formatted sql logicalFilePath:bootstrap/202612071650_master_inherits_migrator.sql

--changeset claude:202612071650-1 splitStatements:false
--comment: Runs before the roles changeset. Since PostgreSQL 16 a master without superuser (the RDS master) gets only what createrole_self_grant names on a role it creates, and the roles changeset names SET alone; to grant rights on the schemas migrator owns, the master must also inherit migrator's privileges. So migrator is created here first, with both. Idempotent: where migrator exists already it changes nothing, and the roles changeset's rollback drops migrator.
SET createrole_self_grant = 'set, inherit';
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'migrator') THEN
    CREATE ROLE migrator LOGIN;
  END IF;
END $$;
--rollback empty
