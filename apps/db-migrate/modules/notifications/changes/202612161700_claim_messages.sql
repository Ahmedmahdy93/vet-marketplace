--liquibase formatted sql logicalFilePath:notifications/202612161700_claim_messages.sql

--changeset claude:202612161700-1
--comment: The messages about claims on defective or expired packs (spec, "Returns": "the buyer opens a claim with photos within the claim window; the seller resolves it; admin can step in if there is a dispute"): to the seller's team when a buyer opens a claim (with the day to answer by), disputes it or withdraws it; to the buyer (the member who opened it and the owners) when the store answers, with the day to dispute by; to both when staff decide. An answer that stood closes the claim without a message. By SMS and email in Arabic and English, like the order messages; staff change the words at /v1/admin/notifications/templates. Only inserted; staff edits are kept.
INSERT INTO notifications.templates (key, description, enabled) VALUES
  ('claim_opened', 'To the seller''s team when a buyer opens a claim on defective or expired packs, with the day to answer by.', true),
  ('claim_resolved', 'To the buyer (the member who opened the claim and the owners) when the store answers it, with the day to dispute by.', true),
  ('claim_disputed', 'To the seller''s team when the buyer asks the platform''s staff to step in on a claim.', true),
  ('claim_decided', 'To the buyer and the seller''s team when the platform''s staff decide a claim for good.', true),
  ('claim_withdrawn', 'To the seller''s team when the buyer withdraws a claim.', true)
ON CONFLICT (key) DO NOTHING;
INSERT INTO notifications.template_channels (template_key, channel) VALUES
  ('claim_opened', 'email'), ('claim_opened', 'sms'),
  ('claim_resolved', 'email'), ('claim_resolved', 'sms'),
  ('claim_disputed', 'email'), ('claim_disputed', 'sms'),
  ('claim_decided', 'email'), ('claim_decided', 'sms'),
  ('claim_withdrawn', 'email'), ('claim_withdrawn', 'sms')
ON CONFLICT DO NOTHING;
INSERT INTO notifications.template_translations (template_key, language_code, subject, body, whatsapp_template_name, whatsapp_language_code, whatsapp_review_status) VALUES
  ('claim_opened', 'ar', 'شكوى رقم {claimNumber} على الطلب {orderNumber}', 'فتح المشتري {organizationName} الشكوى رقم {claimNumber} على {quantity, plural, one {عبوة واحدة} two {عبوتين} few {# عبوات} many {# عبوة} other {# عبوة}} من {productName} في الطلب {orderNumber} {kind, select, expired {لانتهاء صلاحيتها} other {لوجود عيب بها}}. ردّوا عليها من صفحة الشكاوى قبل {answerBy}: استرداد أو استبدال أو رفض مع ذكر السبب.', NULL, NULL, NULL),
  ('claim_opened', 'en', 'Claim {claimNumber} on order {orderNumber}', '{organizationName} opened claim {claimNumber} on {quantity, plural, one {# pack} other {# packs}} of {productName} from order {orderNumber}: {kind, select, expired {expired} other {defective}}. Answer it from your claims page by {answerBy}: refund, replace, or reject with the reason.', NULL, NULL, NULL),
  ('claim_resolved', 'ar', 'رد متجر {storeName} على الشكوى رقم {claimNumber}', 'ردّ متجر {storeName} على الشكوى رقم {claimNumber} على {productName} (الطلب {orderNumber}): {resolution, select, refund {استرداد مبلغ {refundAmount}.} replace {استبدال العبوات.} other {رفض الشكوى.}}{hasNote, select, yes { {resolution, select, rejected {السبب} other {ملاحظة}}: {note}} other {}} إذا لم توافقوا على الرد، اطلبوا تدخل المنصة من صفحة الشكوى قبل {disputeBy}.', NULL, NULL, NULL),
  ('claim_resolved', 'en', '{storeName} answered claim {claimNumber}', '{storeName} answered your claim {claimNumber} on {productName} (order {orderNumber}): {resolution, select, refund {a refund of {refundAmount}.} replace {the packs will be replaced.} other {the claim is rejected.}}{hasNote, select, yes { {resolution, select, rejected {Reason} other {Note}}: {note}} other {}} If you disagree, ask the platform to step in from the claim''s page by {disputeBy}.', NULL, NULL, NULL),
  ('claim_disputed', 'ar', 'الشكوى رقم {claimNumber} لدى فريق المنصة', 'طلب المشتري {organizationName} تدخل فريق المنصة في الشكوى رقم {claimNumber} على {productName} (الطلب {orderNumber}). السبب: {reason} سيقرر فريق المنصة، ويمكنكم الرد على الشكوى من صفحة الشكاوى حتى يصدر القرار.', NULL, NULL, NULL),
  ('claim_disputed', 'en', 'Claim {claimNumber} went to the platform''s staff', '{organizationName} asked the platform''s staff to step in on claim {claimNumber} on {productName} (order {orderNumber}). Reason: {reason} Staff will decide; until they do, you can still answer the claim from your claims page.', NULL, NULL, NULL),
  ('claim_decided', 'ar', 'قرار في الشكوى رقم {claimNumber}', 'قرر فريق المنصة في الشكوى رقم {claimNumber} على {productName} (الطلب {orderNumber}): {resolution, select, refund {يرد المتجر مبلغ {refundAmount}.} replace {يستبدل المتجر العبوات.} other {رفض الشكوى.}} السبب: {reason} هذا القرار نهائي.', NULL, NULL, NULL),
  ('claim_decided', 'en', 'Decision on claim {claimNumber}', 'The platform''s staff decided claim {claimNumber} on {productName} (order {orderNumber}): {resolution, select, refund {the store refunds {refundAmount}.} replace {the store replaces the packs.} other {the claim is rejected.}} Reason: {reason} This decision is final.', NULL, NULL, NULL),
  ('claim_withdrawn', 'ar', 'سحب الشكوى رقم {claimNumber}', 'سحب المشتري {organizationName} الشكوى رقم {claimNumber} على {productName} (الطلب {orderNumber})، فلم يعد الرد عليها مطلوبًا.', NULL, NULL, NULL),
  ('claim_withdrawn', 'en', 'Claim {claimNumber} withdrawn', '{organizationName} withdrew claim {claimNumber} on {productName} (order {orderNumber}). No answer is needed any more.', NULL, NULL, NULL)
ON CONFLICT (template_key, language_code) DO NOTHING;
--rollback DELETE FROM notifications.template_translations WHERE template_key IN ('claim_opened', 'claim_resolved', 'claim_disputed', 'claim_decided', 'claim_withdrawn');
--rollback DELETE FROM notifications.template_channels WHERE template_key IN ('claim_opened', 'claim_resolved', 'claim_disputed', 'claim_decided', 'claim_withdrawn');
--rollback DELETE FROM notifications.templates WHERE key IN ('claim_opened', 'claim_resolved', 'claim_disputed', 'claim_decided', 'claim_withdrawn');
