--liquibase formatted sql logicalFilePath:identity/202612080020_otp_purposes.sql

--changeset claude:202612080020-1
--comment: One-time codes now also reset passwords (see "API" in the architecture doc: password reset answers the same whether or not the account exists). The code goes by SMS to a phone or by email to an address; the table keeps hashes only, as before. The check is re-added NOT VALID and validated in its own statement, so the table is not scanned under the ACCESS EXCLUSIVE lock.
ALTER TABLE identity.otp_codes DROP CONSTRAINT otp_codes_purpose_check;
ALTER TABLE identity.otp_codes ADD CONSTRAINT otp_codes_purpose_check CHECK (purpose IN ('sign_in', 'password_reset')) NOT VALID;
ALTER TABLE identity.otp_codes VALIDATE CONSTRAINT otp_codes_purpose_check;
--rollback ALTER TABLE identity.otp_codes DROP CONSTRAINT otp_codes_purpose_check;
--rollback ALTER TABLE identity.otp_codes ADD CONSTRAINT otp_codes_purpose_check CHECK (purpose IN ('sign_in'));
