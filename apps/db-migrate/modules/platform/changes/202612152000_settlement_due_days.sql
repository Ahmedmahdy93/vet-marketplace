--liquibase formatted sql logicalFilePath:platform/202612152000_settlement_due_days.sql

--changeset claude:202612152000-1
--comment: When a seller's monthly statement is due (spec, "Settlements": at the end of each month the seller receives a statement and pays what it owes; architecture doc, "Monthly settlement": a statement is issued with a due date). Days after the statement is issued, from 1 to 60; 10 at launch, a first guess the owner can change in the admin settings without a release. settlement_grace_days then counts from the due date.
ALTER TABLE platform.settings
  ADD COLUMN settlement_due_days integer NOT NULL DEFAULT 10
  CONSTRAINT settings_settlement_due_days_check CHECK (settlement_due_days BETWEEN 1 AND 60);
GRANT UPDATE (settlement_due_days) ON platform.settings TO platform_rw;
--rollback ALTER TABLE platform.settings DROP COLUMN settlement_due_days;
