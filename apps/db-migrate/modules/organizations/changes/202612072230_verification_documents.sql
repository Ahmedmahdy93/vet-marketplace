--liquibase formatted sql logicalFilePath:organizations/202612072230_verification_documents.sql

--changeset claude:202612072230-1
--comment: Documents a buyer uploads for verification (commercial register, tax card, practice licence). The file lives in the uploads bucket under storage_key, uploaded straight from the browser with a signed POST policy; the API attaches the key only once the object exists. Review columns come with the buyer_verification flow.
CREATE TABLE organizations.verification_documents (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES organizations.organizations (id),
  kind text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL,
  uploaded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT verification_documents_kind_check CHECK (kind IN ('commercial_register', 'tax_card', 'practice_licence', 'other')),
  CONSTRAINT verification_documents_storage_key_check CHECK (storage_key ~ '^verification-documents/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.[a-z0-9]{3,4}$'),
  CONSTRAINT verification_documents_content_type_check CHECK (length(content_type) BETWEEN 3 AND 100),
  CONSTRAINT verification_documents_size_bytes_check CHECK (size_bytes > 0)
);
CREATE INDEX verification_documents_organization_idx ON organizations.verification_documents (organization_id);
GRANT SELECT, INSERT, DELETE ON organizations.verification_documents TO organizations_rw;
--rollback DROP TABLE organizations.verification_documents;
