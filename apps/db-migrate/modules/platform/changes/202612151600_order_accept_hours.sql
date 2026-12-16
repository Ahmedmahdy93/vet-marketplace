--liquibase formatted sql logicalFilePath:platform/202612151600_order_accept_hours.sql

--changeset claude:202612151600-1
--comment: How long a seller has to accept or reject a new order before the orders desk flags it (spec, "Seller features": accept or reject new orders within a set time; "Orders desk": flags for orders not accepted on time). Hours, from 1 to a week; 24 at launch, a first guess the owner can change in the admin settings without a release.
ALTER TABLE platform.settings
  ADD COLUMN order_accept_hours integer NOT NULL DEFAULT 24
  CONSTRAINT settings_order_accept_hours_check CHECK (order_accept_hours BETWEEN 1 AND 168);
GRANT UPDATE (order_accept_hours) ON platform.settings TO platform_rw;
--rollback ALTER TABLE platform.settings DROP COLUMN order_accept_hours;
