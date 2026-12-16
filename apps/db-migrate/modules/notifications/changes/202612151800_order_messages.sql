--liquibase formatted sql logicalFilePath:notifications/202612151800_order_messages.sql

--changeset claude:202612151800-1
--comment: The messages about orders and payments (spec: "Notifications by SMS and WhatsApp for order confirmed, shipped and delivered"; "Seller accepts (or rejects, with stock released and buyer notified)"): to the seller's team for a new, late or cancelled order, a step staff took in its name, a transfer proof to check and a refund owed; to the buyer (the member who placed the order and the owners) for each step of the order, a confirmed InstaPay transfer, a rejected proof and a refund. The words staff start from, in both languages, on SMS and email; WhatsApp joins a template once its Meta template is approved. Only inserted; staff edits are kept.
INSERT INTO notifications.templates (key, description, enabled) VALUES
  ('order_placed', 'To the seller''s team when a buyer places an order with the store.', true),
  ('order_overdue', 'To the seller''s team when an order waits too long to be accepted or shipped.', true),
  ('order_cancelled_by_buyer', 'To the seller''s team when the buyer cancels an order.', true),
  ('order_changed_by_staff', 'To the seller''s team when platform staff take a step on one of its orders, with the reason.', true),
  ('payment_proof_submitted', 'To the seller''s team when the buyer sends proof of an InstaPay transfer.', true),
  ('payment_refund_due', 'To the seller''s team when an order ends after its money came in: the buyer is owed a refund.', true),
  ('order_accepted', 'To the buyer (the member who placed the order and the owners) when the store accepts the order, with how to pay.', true),
  ('order_rejected', 'To the buyer when the store rejects the order, with the reason.', true),
  ('order_shipped', 'To the buyer when the store ships the order, with the courier and the tracking number when given.', true),
  ('order_delivered', 'To the buyer when the order is delivered.', true),
  ('order_delivery_failed', 'To the buyer when the store could not deliver the order, with the reason.', true),
  ('order_cancelled', 'To the buyer when the store or platform staff cancel the order, with the reason.', true),
  ('payment_confirmed', 'To the buyer when the store confirms an InstaPay transfer.', true),
  ('payment_proof_rejected', 'To the buyer when the store rejects a proof of transfer, with the reason.', true),
  ('payment_refunded', 'To the buyer when the store records a refund.', true)
ON CONFLICT (key) DO NOTHING;
INSERT INTO notifications.template_channels (template_key, channel) VALUES
  ('order_placed', 'email'), ('order_placed', 'sms'),
  ('order_overdue', 'email'), ('order_overdue', 'sms'),
  ('order_cancelled_by_buyer', 'email'), ('order_cancelled_by_buyer', 'sms'),
  ('order_changed_by_staff', 'email'), ('order_changed_by_staff', 'sms'),
  ('payment_proof_submitted', 'email'), ('payment_proof_submitted', 'sms'),
  ('payment_refund_due', 'email'), ('payment_refund_due', 'sms'),
  ('order_accepted', 'email'), ('order_accepted', 'sms'),
  ('order_rejected', 'email'), ('order_rejected', 'sms'),
  ('order_shipped', 'email'), ('order_shipped', 'sms'),
  ('order_delivered', 'email'), ('order_delivered', 'sms'),
  ('order_delivery_failed', 'email'), ('order_delivery_failed', 'sms'),
  ('order_cancelled', 'email'), ('order_cancelled', 'sms'),
  ('payment_confirmed', 'email'), ('payment_confirmed', 'sms'),
  ('payment_proof_rejected', 'email'), ('payment_proof_rejected', 'sms'),
  ('payment_refunded', 'email'), ('payment_refunded', 'sms')
ON CONFLICT DO NOTHING;
INSERT INTO notifications.template_translations (template_key, language_code, subject, body, whatsapp_template_name, whatsapp_language_code, whatsapp_review_status) VALUES
  ('order_placed', 'ar', 'طلب جديد رقم {orderNumber}', 'وصلكم طلب جديد رقم {orderNumber} من {organizationName}: {lineCount, plural, zero {لا أصناف} one {صنف واحد} two {صنفان} few {# أصناف} many {# صنفًا} other {# صنف}} بإجمالي {totalDue}، {paymentMethod, select, instapay {والدفع عبر إنستاباي} other {والدفع نقدًا عند الاستلام}}. اقبلوا الطلب أو ارفضوه من صفحة الطلبات.', NULL, NULL, NULL),
  ('order_placed', 'en', 'New order {orderNumber}', 'New order {orderNumber} from {organizationName}: {lineCount, plural, one {# item} other {# items}}, {totalDue}, {paymentMethod, select, instapay {paid by InstaPay} other {cash on delivery}}. Accept or reject it from your orders page.', NULL, NULL, NULL),
  ('order_overdue', 'ar', 'الطلب رقم {orderNumber} متأخر', 'الطلب رقم {orderNumber} من {organizationName} متأخر: {kind, select, not_shipped {قبلتموه ولم يُشحن بعد} other {ما زال ينتظر قبولكم أو رفضكم}}. يُرجى التعامل معه اليوم.', NULL, NULL, NULL),
  ('order_overdue', 'en', 'Order {orderNumber} is late', 'Order {orderNumber} from {organizationName} is late: {kind, select, not_shipped {it was accepted but has not shipped yet} other {it is still waiting for you to accept or reject it}}. Please take care of it today.', NULL, NULL, NULL),
  ('order_cancelled_by_buyer', 'ar', 'أُلغي الطلب رقم {orderNumber}', 'ألغى المشتري {organizationName} الطلب رقم {orderNumber}، وعادت الكميات المحجوزة له متاحة للبيع.{hasReason, select, yes { السبب: {reason}} other {}}', NULL, NULL, NULL),
  ('order_cancelled_by_buyer', 'en', 'Order {orderNumber} was cancelled', '{organizationName} cancelled order {orderNumber}, and the packs held for it are on sale again.{hasReason, select, yes { Reason: {reason}} other {}}', NULL, NULL, NULL),
  ('order_changed_by_staff', 'ar', 'تغيير على الطلب رقم {orderNumber} من فريق المنصة', 'قام فريق المنصة {status, select, accepted {بقبول} rejected {برفض} shipped {بتسجيل شحن} delivered {بتسجيل تسليم} delivery_failed {بتسجيل تعذّر تسليم} cancelled {بإلغاء} other {بتغيير}} الطلب رقم {orderNumber}. السبب: {reason}', NULL, NULL, NULL),
  ('order_changed_by_staff', 'en', 'Order {orderNumber} was changed by the platform team', 'The platform team {status, select, accepted {accepted} rejected {rejected} shipped {marked as shipped} delivered {marked as delivered} delivery_failed {marked as not delivered} cancelled {cancelled} other {changed}} order {orderNumber}. Reason: {reason}', NULL, NULL, NULL),
  ('payment_proof_submitted', 'ar', 'الطلب رقم {orderNumber}: تحويل إنستاباي للمراجعة', 'وصل من {organizationName} إثبات تحويل عبر إنستاباي بمبلغ {amount} للطلب رقم {orderNumber}. تأكدوا من وصول المبلغ، ثم أكّدوا الدفع أو ارفضوا الإثبات من صفحة الطلب.', NULL, NULL, NULL),
  ('payment_proof_submitted', 'en', 'Order {orderNumber}: an InstaPay transfer to check', '{organizationName} sent proof of an InstaPay transfer of {amount} for order {orderNumber}. Check that the money arrived, then confirm the payment or reject the proof on the order page.', NULL, NULL, NULL),
  ('payment_refund_due', 'ar', 'الطلب رقم {orderNumber}: رد مبلغ {amount}', '{closedReason, select, order_rejected {رُفض} delivery_failed {تعذّر تسليم} other {أُلغي}} الطلب رقم {orderNumber} من {organizationName}، لكن مبلغه ({amount}) وصلكم. أعيدوا المبلغ إلى المشتري وسجّلوا ذلك في صفحة الطلب.', NULL, NULL, NULL),
  ('payment_refund_due', 'en', 'Order {orderNumber}: refund {amount}', 'Order {orderNumber} from {organizationName} {closedReason, select, order_rejected {was rejected} delivery_failed {was not delivered} other {was cancelled}}, but its payment of {amount} came in. Send the money back to the buyer and record the refund on the order page.', NULL, NULL, NULL),
  ('order_accepted', 'ar', 'تم قبول طلبكم رقم {orderNumber}', 'قبل متجر {storeName} طلبكم رقم {orderNumber}. {paymentMethod, select, instapay {حوّلوا {totalDue} عبر إنستاباي إلى {instapayAddress}، ثم أرسلوا رقم التحويل من صفحة الطلب، وسيُشحن الطلب بعد أن يؤكد المتجر وصول المبلغ.} other {ادفعوا {totalDue} نقدًا عند الاستلام.}}', NULL, NULL, NULL),
  ('order_accepted', 'en', '{storeName} accepted order {orderNumber}', '{storeName} accepted order {orderNumber}. {paymentMethod, select, instapay {Transfer {totalDue} by InstaPay to {instapayAddress}, then send the transfer reference from the order page: the order ships once the store confirms the money.} other {Pay {totalDue} in cash when it arrives.}}', NULL, NULL, NULL),
  ('order_rejected', 'ar', 'تعذّر على متجر {storeName} تنفيذ الطلب رقم {orderNumber}', 'اعتذر متجر {storeName} عن تنفيذ طلبكم رقم {orderNumber}، ويمكنكم إعادة طلب الأصناف نفسها من صفحة الطلب. السبب: {reason}', NULL, NULL, NULL),
  ('order_rejected', 'en', '{storeName} could not take order {orderNumber}', '{storeName} could not take order {orderNumber}. You can order the same items again from the order page. Reason: {reason}', NULL, NULL, NULL),
  ('order_shipped', 'ar', 'طلبكم رقم {orderNumber} في الطريق', 'شحن متجر {storeName} طلبكم رقم {orderNumber}.{hasCourier, select, yes { شركة الشحن: {courierName}.} other {}}{hasTracking, select, yes { رقم التتبع: {trackingNumber}} other {}}', NULL, NULL, NULL),
  ('order_shipped', 'en', 'Order {orderNumber} is on its way', '{storeName} shipped order {orderNumber}.{hasCourier, select, yes { Courier: {courierName}.} other {}}{hasTracking, select, yes { Tracking number: {trackingNumber}} other {}}', NULL, NULL, NULL),
  ('order_delivered', 'ar', 'تم تسليم طلبكم رقم {orderNumber}', 'تم تسليم طلبكم رقم {orderNumber} من متجر {storeName}. شكرًا لطلبكم، وإن وصلكم صنف تالف أو منتهي الصلاحية فتواصلوا مع المتجر.', NULL, NULL, NULL),
  ('order_delivered', 'en', 'Order {orderNumber} was delivered', 'Order {orderNumber} from {storeName} was delivered. Thank you for ordering. If an item arrived defective or expired, contact the store.', NULL, NULL, NULL),
  ('order_delivery_failed', 'ar', 'تعذّر تسليم طلبكم رقم {orderNumber}', 'تعذّر على متجر {storeName} تسليم طلبكم رقم {orderNumber}، ولن يُعاد إرساله. يمكنكم إعادة طلب الأصناف من صفحة الطلب. السبب: {reason}', NULL, NULL, NULL),
  ('order_delivery_failed', 'en', 'Order {orderNumber} could not be delivered', '{storeName} could not deliver order {orderNumber}, and it will not be sent again. You can order the items again from the order page. Reason: {reason}', NULL, NULL, NULL),
  ('order_cancelled', 'ar', 'أُلغي طلبكم رقم {orderNumber}', '{by, select, staff {ألغى فريق المنصة} other {ألغى متجر {storeName}}} طلبكم رقم {orderNumber}، ويمكنكم إعادة طلب الأصناف من صفحة الطلب. السبب: {reason}', NULL, NULL, NULL),
  ('order_cancelled', 'en', 'Order {orderNumber} was cancelled', '{by, select, staff {The platform team} other {{storeName}}} cancelled order {orderNumber}. You can order the items again from the order page. Reason: {reason}', NULL, NULL, NULL),
  ('payment_confirmed', 'ar', 'وصل مبلغ طلبكم رقم {orderNumber}', 'أكّد متجر {storeName} وصول تحويلكم عبر إنستاباي بمبلغ {amount} للطلب رقم {orderNumber}، ويمكنه الآن شحن الطلب.', NULL, NULL, NULL),
  ('payment_confirmed', 'en', 'Payment received for order {orderNumber}', '{storeName} confirmed your InstaPay transfer of {amount} for order {orderNumber}. The store can now ship it.', NULL, NULL, NULL),
  ('payment_proof_rejected', 'ar', 'الطلب رقم {orderNumber}: لم يُقبل إثبات التحويل', 'لم يتمكن متجر {storeName} من مطابقة إثبات تحويلكم عبر إنستاباي للطلب رقم {orderNumber} ({amount}). راجعوا التحويل وأرسلوا الإثبات مرة أخرى من صفحة الطلب. السبب: {reason}', NULL, NULL, NULL),
  ('payment_proof_rejected', 'en', 'Order {orderNumber}: transfer proof not accepted', '{storeName} could not match your InstaPay transfer proof for order {orderNumber} ({amount}). Check the transfer and send the proof again from the order page. Reason: {reason}', NULL, NULL, NULL),
  ('payment_refunded', 'ar', 'رد مبلغ الطلب رقم {orderNumber}', 'أعاد متجر {storeName} مبلغ {amount} الخاص بالطلب رقم {orderNumber}.{hasReference, select, yes { رقم التحويل: {refundReference}} other {}}', NULL, NULL, NULL),
  ('payment_refunded', 'en', 'Refund for order {orderNumber}', '{storeName} sent back {amount} for order {orderNumber}.{hasReference, select, yes { Transfer reference: {refundReference}} other {}}', NULL, NULL, NULL)
ON CONFLICT (template_key, language_code) DO NOTHING;
--rollback DELETE FROM notifications.template_translations WHERE template_key IN ('order_placed', 'order_overdue', 'order_cancelled_by_buyer', 'order_changed_by_staff', 'payment_proof_submitted', 'payment_refund_due', 'order_accepted', 'order_rejected', 'order_shipped', 'order_delivered', 'order_delivery_failed', 'order_cancelled', 'payment_confirmed', 'payment_proof_rejected', 'payment_refunded');
--rollback DELETE FROM notifications.template_channels WHERE template_key IN ('order_placed', 'order_overdue', 'order_cancelled_by_buyer', 'order_changed_by_staff', 'payment_proof_submitted', 'payment_refund_due', 'order_accepted', 'order_rejected', 'order_shipped', 'order_delivered', 'order_delivery_failed', 'order_cancelled', 'payment_confirmed', 'payment_proof_rejected', 'payment_refunded');
--rollback DELETE FROM notifications.templates WHERE key IN ('order_placed', 'order_overdue', 'order_cancelled_by_buyer', 'order_changed_by_staff', 'payment_proof_submitted', 'payment_refund_due', 'order_accepted', 'order_rejected', 'order_shipped', 'order_delivered', 'order_delivery_failed', 'order_cancelled', 'payment_confirmed', 'payment_proof_rejected', 'payment_refunded');
