--liquibase formatted sql logicalFilePath:notifications/202612152000_settlement_messages.sql

--changeset claude:202612152000-1
--comment: The message about a seller's monthly statement (spec, "Settlements": at the end of each month the seller receives a settlement statement and pays what it owes): to the seller's whole team when commission.SettlementIssued is published, with the commission, the VAT, the total due and the due date, or that nothing is due (as in the launch promotion). By SMS and email in Arabic and English at launch, like the order messages; staff change the words at /v1/admin/notifications/templates. The month and the due date are written out in each person's language, the amounts as prices.
INSERT INTO notifications.templates (key, description, enabled) VALUES
  ('settlement_issued', 'To the seller''s team when its monthly statement is issued, with the amount due and the due date.', true)
ON CONFLICT (key) DO NOTHING;
INSERT INTO notifications.template_channels (template_key, channel) VALUES
  ('settlement_issued', 'email'), ('settlement_issued', 'sms')
ON CONFLICT DO NOTHING;
INSERT INTO notifications.template_translations (template_key, language_code, subject, body, whatsapp_template_name, whatsapp_language_code, whatsapp_review_status) VALUES
  ('settlement_issued', 'ar', 'كشف حساب {storeName} عن شهر {month}', '{hasAmountDue, select, yes {كشف حسابكم عن شهر {month} جاهز: {lineCount, plural, zero {لا بنود} one {بند واحد} two {بندان} few {# بنود} many {# بندًا} other {# بند}} من الطلبات، بعمولة {commissionTotal} وضريبة قيمة مضافة {vatAmount}، والإجمالي {totalDue}. يُرجى السداد في موعد أقصاه {dueDate}. تجدون كل البنود في صفحة كشوف الحساب بمتجركم.} other {كشف حسابكم عن شهر {month} جاهز: {lineCount, plural, zero {لا بنود} one {بند واحد} two {بندان} few {# بنود} many {# بندًا} other {# بند}} من الطلبات، ولا مبلغ مستحق هذا الشهر. تجدون كل البنود في صفحة كشوف الحساب بمتجركم.}}', NULL, NULL, NULL),
  ('settlement_issued', 'en', '{storeName}: statement for {month}', '{hasAmountDue, select, yes {Your statement for {month} is ready: {lineCount, plural, one {# order line} other {# order lines}}, commission of {commissionTotal} and VAT of {vatAmount}, {totalDue} in all. Please pay it by {dueDate}. Every line is on the statements page of the store.} other {Your statement for {month} is ready: {lineCount, plural, one {# order line} other {# order lines}} and nothing to pay this month. Every line is on the statements page of the store.}}', NULL, NULL, NULL)
ON CONFLICT (template_key, language_code) DO NOTHING;
--rollback DELETE FROM notifications.template_translations WHERE template_key = 'settlement_issued';
--rollback DELETE FROM notifications.template_channels WHERE template_key = 'settlement_issued';
--rollback DELETE FROM notifications.templates WHERE key = 'settlement_issued';
