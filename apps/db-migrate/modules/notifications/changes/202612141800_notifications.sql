--liquibase formatted sql logicalFilePath:notifications/202612141800_notifications.sql

--changeset claude:202612141800-1
--comment: Message templates (architecture doc, "Multilingual data": notification templates with one translation row per language). id is the aggregate id its audit events carry (the outbox keys aggregates by uuid); key names the kind of message the code knows (seller_approved, stock_low, ...): the code decides when one is sent and which values it carries, staff decide the words. enabled gates sending; channels (next table) say how it goes out. version is the optimistic lock (409 common.version_conflict on a stale write).
CREATE TABLE notifications.templates (
  key text PRIMARY KEY,
  id uuid NOT NULL DEFAULT uuidv7(),
  description text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT templates_key_check CHECK (key ~ '^[a-z][a-z0-9_]{1,59}$'),
  CONSTRAINT templates_description_check CHECK (length(description) BETWEEN 1 AND 300),
  CONSTRAINT templates_id_key UNIQUE (id),
  CONSTRAINT templates_version_check CHECK (version >= 1)
);
GRANT SELECT, INSERT, UPDATE ON notifications.templates TO notifications_rw;
--rollback DROP TABLE notifications.templates;

--changeset claude:202612141800-2
--comment: The channels a template goes out on (spec: SMS and WhatsApp, email optional): one row per channel rather than an array. A delivery is attempted on every listed channel the recipient has an address for.
CREATE TABLE notifications.template_channels (
  template_key text NOT NULL REFERENCES notifications.templates (key),
  channel text NOT NULL,
  CONSTRAINT template_channels_pkey PRIMARY KEY (template_key, channel),
  CONSTRAINT template_channels_channel_check CHECK (channel IN ('sms', 'whatsapp', 'email'))
);
GRANT SELECT, INSERT, DELETE ON notifications.template_channels TO notifications_rw;
--rollback DROP TABLE notifications.template_channels;

--changeset claude:202612141800-3
--comment: One translation row per language: the email subject and the ICU body for SMS and email (Arabic has six plural forms, so counts go through ICU plural). WhatsApp sends Meta-approved templates, so the row also names the template at Meta, the language code Meta uses (ar_EG, en_US) and the review status; a template goes out on WhatsApp only once every required language is approved. The parameters Meta's template takes are the next table, in order.
CREATE TABLE notifications.template_translations (
  template_key text NOT NULL REFERENCES notifications.templates (key),
  language_code text NOT NULL,
  subject text,
  body text NOT NULL,
  whatsapp_template_name text,
  whatsapp_language_code text,
  whatsapp_review_status text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT template_translations_pkey PRIMARY KEY (template_key, language_code),
  CONSTRAINT template_translations_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT template_translations_subject_check CHECK (subject IS NULL OR length(subject) BETWEEN 1 AND 200),
  CONSTRAINT template_translations_body_check CHECK (length(body) BETWEEN 1 AND 4000),
  CONSTRAINT template_translations_whatsapp_template_name_check CHECK (whatsapp_template_name IS NULL OR (char_length(whatsapp_template_name) <= 512 AND whatsapp_template_name ~ '^[a-z0-9_]+$')),
  CONSTRAINT template_translations_whatsapp_language_code_check CHECK (whatsapp_language_code IS NULL OR whatsapp_language_code ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  CONSTRAINT template_translations_whatsapp_review_status_check CHECK (whatsapp_review_status IS NULL OR whatsapp_review_status IN ('pending', 'approved', 'rejected')),
  CONSTRAINT template_translations_whatsapp_check CHECK ((whatsapp_template_name IS NULL) = (whatsapp_language_code IS NULL) AND (whatsapp_template_name IS NULL) = (whatsapp_review_status IS NULL))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications.template_translations TO notifications_rw;
--rollback DROP TABLE notifications.template_translations;

--changeset claude:202612141800-4
--comment: The values a WhatsApp template takes, by position: the names of the message's parameters (storeName, reason, ...) in the order Meta's template expects them ({{1}}, {{2}}, ...). Replaced as a whole with the translation.
CREATE TABLE notifications.template_whatsapp_parameters (
  template_key text NOT NULL,
  language_code text NOT NULL,
  position smallint NOT NULL,
  name text NOT NULL,
  CONSTRAINT template_whatsapp_parameters_pkey PRIMARY KEY (template_key, language_code, position),
  CONSTRAINT template_whatsapp_parameters_translation_fkey FOREIGN KEY (template_key, language_code) REFERENCES notifications.template_translations (template_key, language_code) ON DELETE CASCADE,
  CONSTRAINT template_whatsapp_parameters_position_check CHECK (position BETWEEN 1 AND 20),
  CONSTRAINT template_whatsapp_parameters_name_check CHECK (name ~ '^[a-z][A-Za-z0-9]{0,59}$')
);
GRANT SELECT, INSERT, DELETE ON notifications.template_whatsapp_parameters TO notifications_rw;
--rollback DROP TABLE notifications.template_whatsapp_parameters;

--changeset claude:202612141800-5
--comment: Deliveries (architecture doc, "Core tables": unique event_id, user_id, channel): one row per message sent to one person on one channel, written by the event consumer in the worker in the same transaction as its processed_events row, so a redelivered event adds nothing. The relay enqueues queued rows (enqueued_at) and the channel's job sends them; sent, failed and skipped are final. recipient_address is the address the message went to and body the text, so staff can see what a person got; erasure clears both (personal-data.yaml). error holds the provider's error class and message, never the message or the address.
CREATE TABLE notifications.deliveries (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  event_id uuid NOT NULL,
  event_type text NOT NULL,
  user_id uuid NOT NULL,
  channel text NOT NULL,
  template_key text NOT NULL REFERENCES notifications.templates (key),
  language_code text NOT NULL,
  recipient_address text,
  subject text,
  body text,
  status text NOT NULL DEFAULT 'queued',
  skip_reason text,
  error text,
  provider_message_id text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  enqueued_at timestamptz,
  sent_at timestamptz,
  failed_at timestamptz,
  CONSTRAINT deliveries_event_user_channel_key UNIQUE (event_id, user_id, channel),
  CONSTRAINT deliveries_channel_check CHECK (channel IN ('sms', 'whatsapp', 'email')),
  CONSTRAINT deliveries_language_code_check CHECK (language_code ~ '^[a-z]{2}$'),
  CONSTRAINT deliveries_status_check CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  CONSTRAINT deliveries_skip_reason_check CHECK ((status = 'skipped') = (skip_reason IS NOT NULL)),
  CONSTRAINT deliveries_attempts_check CHECK (attempts >= 0)
);
CREATE INDEX deliveries_queued_idx ON notifications.deliveries (created_at) WHERE status = 'queued' AND enqueued_at IS NULL;
CREATE INDEX deliveries_user_idx ON notifications.deliveries (user_id, created_at DESC);
CREATE INDEX deliveries_created_idx ON notifications.deliveries (created_at DESC, id DESC);
GRANT SELECT, INSERT, UPDATE ON notifications.deliveries TO notifications_rw;
--rollback DROP TABLE notifications.deliveries;

--changeset claude:202612141800-6
--comment: The launch templates (spec, "Buyer features" and "Seller features"): the words staff start from, in both languages, on SMS and email; WhatsApp joins a template once its Meta template is approved (PUT /v1/admin/notifications/templates/{key}). Only inserted; staff edits are kept.
INSERT INTO notifications.templates (key, description, enabled) VALUES
  ('seller_approved', 'To the seller''s team when staff approve the seller: the store is live.', true),
  ('seller_suspended', 'To the seller''s team when staff suspend the seller, with the reason.', true),
  ('seller_reinstated', 'To the seller''s team when staff reinstate the seller.', true),
  ('seller_closed', 'To the seller''s team when staff close the seller for good.', true),
  ('buyer_verified', 'To the organization''s owners when staff approve its verification.', true),
  ('buyer_verification_rejected', 'To the organization''s owners when staff reject its verification.', true),
  ('stock_low', 'To the seller''s team when an offer''s available stock falls to its threshold.', true),
  ('test_message', 'A staff test: proves that messages reach a person in their language.', true)
ON CONFLICT (key) DO NOTHING;
INSERT INTO notifications.template_channels (template_key, channel) VALUES
  ('seller_approved', 'email'), ('seller_approved', 'sms'),
  ('seller_suspended', 'email'), ('seller_suspended', 'sms'),
  ('seller_reinstated', 'email'), ('seller_reinstated', 'sms'),
  ('seller_closed', 'email'), ('seller_closed', 'sms'),
  ('buyer_verified', 'email'), ('buyer_verified', 'sms'),
  ('buyer_verification_rejected', 'email'), ('buyer_verification_rejected', 'sms'),
  ('stock_low', 'email'), ('stock_low', 'sms'),
  ('test_message', 'email'), ('test_message', 'sms'), ('test_message', 'whatsapp')
ON CONFLICT DO NOTHING;
INSERT INTO notifications.template_translations (template_key, language_code, subject, body, whatsapp_template_name, whatsapp_language_code, whatsapp_review_status) VALUES
  ('seller_approved', 'ar', 'تمت الموافقة على متجر {storeName}', 'تمت الموافقة على متجر {storeName}. يمكن لفريقك الآن إضافة العروض، وسيراها المشترون في المحافظات التي تخدمونها.', NULL, NULL, NULL),
  ('seller_approved', 'en', '{storeName} is approved', '{storeName} is approved. Your team can now add offers, and buyers in the governorates you serve will see them.', NULL, NULL, NULL),
  ('seller_suspended', 'ar', 'تم إيقاف متجر {storeName}', 'تم إيقاف متجر {storeName} مؤقتًا، فعروضكم مخفية ولن تصلكم طلبات جديدة. السبب: {reason}', NULL, NULL, NULL),
  ('seller_suspended', 'en', '{storeName} is suspended', '{storeName} is suspended: your offers are hidden and no new orders will come in. Reason: {reason}', NULL, NULL, NULL),
  ('seller_reinstated', 'ar', 'عاد متجر {storeName} للعمل', 'عاد متجر {storeName} للعمل، وعروضكم ظاهرة للمشترين مرة أخرى.', NULL, NULL, NULL),
  ('seller_reinstated', 'en', '{storeName} is back', '{storeName} is active again, and buyers can see your offers.', NULL, NULL, NULL),
  ('seller_closed', 'ar', 'تم إغلاق متجر {storeName}', 'تم إغلاق متجر {storeName} نهائيًا. تواصل مع فريق المنصة إن كان لديك سؤال.', NULL, NULL, NULL),
  ('seller_closed', 'en', '{storeName} is closed', '{storeName} has been closed. Contact the platform team if you have a question.', NULL, NULL, NULL),
  ('buyer_verified', 'ar', 'تم توثيق {organizationName}', 'تم توثيق {organizationName}. يمكنكم الآن رؤية أسعار الجملة والطلب.', NULL, NULL, NULL),
  ('buyer_verified', 'en', '{organizationName} is verified', '{organizationName} is verified. You can now see wholesale prices and order.', NULL, NULL, NULL),
  ('buyer_verification_rejected', 'ar', 'لم يُقبل طلب توثيق {organizationName}', 'لم يُقبل طلب توثيق {organizationName}. راجع المستندات وأرسل الطلب مرة أخرى.', NULL, NULL, NULL),
  ('buyer_verification_rejected', 'en', '{organizationName} verification not accepted', 'The verification request of {organizationName} was not accepted. Check the documents and send it again.', NULL, NULL, NULL),
  ('stock_low', 'ar', 'المخزون منخفض: {productName}', 'بقي من {productName} لدى {storeName} {available, plural, zero {لا عبوات} one {عبوة واحدة} two {عبوتان} few {# عبوات} many {# عبوة} other {# عبوة}} متاحة للبيع. حدّثوا المخزون قبل نفاده.', NULL, NULL, NULL),
  ('stock_low', 'en', 'Stock is low: {productName}', '{storeName} has {available, plural, one {# pack} other {# packs}} of {productName} left to sell. Update the stock before it runs out.', NULL, NULL, NULL),
  ('test_message', 'ar', 'رسالة تجريبية من المتجر', 'هذه رسالة تجريبية بالعربية وصلتك عبر {channel}. لا حاجة لأي إجراء.', 'test_message', 'ar_EG', 'pending'),
  ('test_message', 'en', 'A test message from the store', 'This is a test message in English, sent to you by {channel}. Nothing to do.', 'test_message', 'en_US', 'pending')
ON CONFLICT (template_key, language_code) DO NOTHING;
INSERT INTO notifications.template_whatsapp_parameters (template_key, language_code, position, name) VALUES
  ('test_message', 'ar', 1, 'channel'),
  ('test_message', 'en', 1, 'channel')
ON CONFLICT DO NOTHING;
--rollback DELETE FROM notifications.template_whatsapp_parameters;
--rollback DELETE FROM notifications.template_translations;
--rollback DELETE FROM notifications.template_channels;
--rollback DELETE FROM notifications.templates;
