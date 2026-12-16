--liquibase formatted sql logicalFilePath:orders/202612162100_invoice_details.sql

--changeset claude:202612162100-1
--comment: The store's registration and address on the order, for its invoice (spec, "Language": invoices in both languages; Consumer Protection Law 181 of 2018, articles 5 and 10, and article 9 of its executive regulations: an invoice names the supplier's legal and trade names, commercial register and tax numbers and address). Copied from Sellers when the order is placed, like the store name and tax number already are, so the invoice reads the same years later whatever the store edits afterwards. Null on orders placed before this change; the address parts are set together.
ALTER TABLE orders.orders
  ADD COLUMN seller_legal_name text,
  ADD COLUMN seller_commercial_register_number text,
  ADD COLUMN seller_region_code text,
  ADD COLUMN seller_city text,
  ADD COLUMN seller_address_line text,
  ADD CONSTRAINT orders_seller_address_check CHECK ((seller_region_code IS NULL) = (seller_city IS NULL) AND (seller_city IS NULL) = (seller_address_line IS NULL));
--rollback ALTER TABLE orders.orders DROP CONSTRAINT orders_seller_address_check, DROP COLUMN seller_address_line, DROP COLUMN seller_city, DROP COLUMN seller_region_code, DROP COLUMN seller_commercial_register_number, DROP COLUMN seller_legal_name;
