--liquibase formatted sql logicalFilePath:notifications/202612161500_quote_messages.sql

--changeset claude:202612161500-1
--comment: The messages about requests for quote (spec, "B2B features": "buyer asks one or more sellers for a price on a large quantity; seller replies with a quote valid for a set time"): to the seller's team when a buyer asks it, with the day it must answer by, and when the buyer turns its quote down, closes the request or takes another store's quote; to the buyer (the member who asked and the owners) when a store sends or changes a quote, declines or withdraws. An accepted quote speaks through the order it becomes (order_placed). By SMS and email in Arabic and English, like the order messages; staff change the words at /v1/admin/notifications/templates. Only inserted; staff edits are kept.
INSERT INTO notifications.templates (key, description, enabled) VALUES
  ('quote_requested', 'To the seller''s team when a buyer asks it for a quote, with the day to answer by.', true),
  ('quote_closed', 'To the seller''s team when the buyer turns its quote down, closes the request or takes another store''s quote.', true),
  ('quote_submitted', 'To the buyer (the member who asked and the owners) when a store sends or changes its quote.', true),
  ('quote_declined', 'To the buyer when a store declines to quote, with the reason.', true),
  ('quote_withdrawn', 'To the buyer when a store withdraws its quote.', true)
ON CONFLICT (key) DO NOTHING;
INSERT INTO notifications.template_channels (template_key, channel) VALUES
  ('quote_requested', 'email'), ('quote_requested', 'sms'),
  ('quote_closed', 'email'), ('quote_closed', 'sms'),
  ('quote_submitted', 'email'), ('quote_submitted', 'sms'),
  ('quote_declined', 'email'), ('quote_declined', 'sms'),
  ('quote_withdrawn', 'email'), ('quote_withdrawn', 'sms')
ON CONFLICT DO NOTHING;
INSERT INTO notifications.template_translations (template_key, language_code, subject, body, whatsapp_template_name, whatsapp_language_code, whatsapp_review_status) VALUES
  ('quote_requested', 'ar', 'طلب عرض سعر رقم {requestNumber}', 'وصلكم طلب عرض سعر رقم {requestNumber} من {organizationName} على {itemCount, plural, zero {لا أصناف} one {صنف واحد} two {صنفين} few {# أصناف} many {# صنفًا} other {# صنف}}. أرسلوا أسعاركم أو اعتذروا من صفحة عروض الأسعار قبل {answerBy}.', NULL, NULL, NULL),
  ('quote_requested', 'en', 'Request for quote {requestNumber}', '{organizationName} asks for a quote ({requestNumber}) on {itemCount, plural, one {# product} other {# products}}. Send your prices or decline from your quotes page by {answerBy}.', NULL, NULL, NULL),
  ('quote_closed', 'ar', 'طلب عرض السعر رقم {requestNumber}', '{why, select, rejected {لم يقبل المشتري {organizationName} عرضكم على طلب عرض السعر رقم {requestNumber}.} another_quote_accepted {اختار المشتري {organizationName} عرض متجر آخر على طلب عرض السعر رقم {requestNumber}، فأُغلق عرضكم.} other {أغلق المشتري {organizationName} طلب عرض السعر رقم {requestNumber}، فلم يعد الرد عليه مطلوبًا.}}{hasReason, select, yes { السبب: {reason}} other {}}', NULL, NULL, NULL),
  ('quote_closed', 'en', 'Request for quote {requestNumber}', '{why, select, rejected {{organizationName} turned down your quote for request {requestNumber}.} another_quote_accepted {{organizationName} took a quote from another store for request {requestNumber}, so yours is closed.} other {{organizationName} closed request {requestNumber}: no answer is needed any more.}}{hasReason, select, yes { Reason: {reason}} other {}}', NULL, NULL, NULL),
  ('quote_submitted', 'ar', '{revised, select, yes {أسعار جديدة} other {عرض سعر}} من {storeName} على الطلب رقم {requestNumber}', '{revised, select, yes {عدّل متجر {storeName} عرضه} other {أرسل متجر {storeName} عرض سعر}} على طلبكم رقم {requestNumber} بإجمالي {total} شامل التوصيل، ويسري حتى {validUntil}. اقبلوه ليصبح طلب شراء أو ارفضوه من صفحة عروض الأسعار.', NULL, NULL, NULL),
  ('quote_submitted', 'en', '{revised, select, yes {New prices} other {A quote}} from {storeName} for request {requestNumber}', '{storeName} {revised, select, yes {changed its quote} other {sent a quote}} for your request {requestNumber}: {total} with delivery, valid until {validUntil}. Accept it to turn it into an order, or turn it down, from your quotes page.', NULL, NULL, NULL),
  ('quote_declined', 'ar', 'اعتذر متجر {storeName} عن الطلب رقم {requestNumber}', 'اعتذر متجر {storeName} عن تقديم عرض سعر على طلبكم رقم {requestNumber}.{hasReason, select, yes { السبب: {reason}} other {}}', NULL, NULL, NULL),
  ('quote_declined', 'en', '{storeName} declined request {requestNumber}', '{storeName} will not quote for your request {requestNumber}.{hasReason, select, yes { Reason: {reason}} other {}}', NULL, NULL, NULL),
  ('quote_withdrawn', 'ar', 'سحب متجر {storeName} عرضه على الطلب رقم {requestNumber}', 'سحب متجر {storeName} عرض السعر الذي أرسله على طلبكم رقم {requestNumber}، فلم يعد قبوله ممكنًا.', NULL, NULL, NULL),
  ('quote_withdrawn', 'en', '{storeName} withdrew its quote for request {requestNumber}', '{storeName} withdrew the quote it sent for your request {requestNumber}, so it can no longer be accepted.', NULL, NULL, NULL)
ON CONFLICT (template_key, language_code) DO NOTHING;
--rollback DELETE FROM notifications.template_translations WHERE template_key IN ('quote_requested', 'quote_closed', 'quote_submitted', 'quote_declined', 'quote_withdrawn');
--rollback DELETE FROM notifications.template_channels WHERE template_key IN ('quote_requested', 'quote_closed', 'quote_submitted', 'quote_declined', 'quote_withdrawn');
--rollback DELETE FROM notifications.templates WHERE key IN ('quote_requested', 'quote_closed', 'quote_submitted', 'quote_declined', 'quote_withdrawn');
