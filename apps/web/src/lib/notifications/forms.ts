/**
 * Pure helpers for the staff notification screens: the template editor's values and body, the
 * delivery log's filters and the test message. Nothing here touches Next.js, so the unit tests
 * cover it. Mirrors `modules/notifications/api/schemas.ts`; the API is the judge.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';

export type NotificationTemplate = components['schemas']['NotificationTemplate'];
export type TemplateKey = NotificationTemplate['key'];
export type TemplateTranslation = components['schemas']['NotificationTemplateTranslation'];
export type WhatsAppTemplate = components['schemas']['WhatsAppTemplate'];
export type ReviewStatus = WhatsAppTemplate['reviewStatus'];
export type Delivery = components['schemas']['Delivery'];
export type DeliveryStatus = Delivery['status'];
export type Channel = Delivery['channel'];
export type MessagePreview = components['schemas']['MessagePreview'];

export const notificationsPath = (sub = ''): string => adminPath(`/notifications${sub}`);
export const templatePath = (key: string): string => notificationsPath(`/templates/${key}`);
export const deliveriesPath = (sub = ''): string => notificationsPath(`/deliveries${sub}`);
export const deliveryPath = (deliveryId: string): string => deliveriesPath(`/${deliveryId}`);
export const TEST_MESSAGE_PATH = notificationsPath('/test-message');

export const CHANNELS = ['email', 'sms', 'whatsapp'] as const satisfies readonly Channel[];
export const isChannel = (value: unknown): value is Channel =>
  typeof value === 'string' && (CHANNELS as readonly string[]).includes(value);

export const TEMPLATE_KEYS = [
  'seller_approved',
  'seller_suspended',
  'seller_reinstated',
  'seller_closed',
  'buyer_verified',
  'buyer_verification_rejected',
  'stock_low',
  'test_message',
  'order_placed',
  'order_overdue',
  'order_cancelled_by_buyer',
  'order_changed_by_staff',
  'payment_proof_submitted',
  'payment_refund_due',
  'order_accepted',
  'order_rejected',
  'order_shipped',
  'order_delivered',
  'order_delivery_failed',
  'order_cancelled',
  'payment_confirmed',
  'payment_proof_rejected',
  'payment_refunded',
  'settlement_issued',
  'settlement_overdue',
  'settlement_payment_recorded',
  'settlement_payment_reversed',
  'quote_requested',
  'quote_closed',
  'quote_submitted',
  'quote_declined',
  'quote_withdrawn',
  'claim_opened',
  'claim_resolved',
  'claim_disputed',
  'claim_decided',
  'claim_withdrawn',
] as const satisfies readonly TemplateKey[];
export const isTemplateKey = (value: unknown): value is TemplateKey =>
  typeof value === 'string' && (TEMPLATE_KEYS as readonly string[]).includes(value);

/** Message keys per template (ICU select keys cannot hold an underscore-led digit, but these are safe). */
export const TEMPLATE_KEY_WORDS = {
  seller_approved: 'sellerApproved',
  seller_suspended: 'sellerSuspended',
  seller_reinstated: 'sellerReinstated',
  seller_closed: 'sellerClosed',
  buyer_verified: 'buyerVerified',
  buyer_verification_rejected: 'buyerVerificationRejected',
  stock_low: 'stockLow',
  test_message: 'testMessage',
  order_placed: 'orderPlaced',
  order_overdue: 'orderOverdue',
  order_cancelled_by_buyer: 'orderCancelledByBuyer',
  order_changed_by_staff: 'orderChangedByStaff',
  payment_proof_submitted: 'paymentProofSubmitted',
  payment_refund_due: 'paymentRefundDue',
  order_accepted: 'orderAccepted',
  order_rejected: 'orderRejected',
  order_shipped: 'orderShipped',
  order_delivered: 'orderDelivered',
  order_delivery_failed: 'orderDeliveryFailed',
  order_cancelled: 'orderCancelled',
  payment_confirmed: 'paymentConfirmed',
  payment_proof_rejected: 'paymentProofRejected',
  payment_refunded: 'paymentRefunded',
  settlement_issued: 'settlementIssued',
  settlement_overdue: 'settlementOverdue',
  settlement_payment_recorded: 'settlementPaymentRecorded',
  settlement_payment_reversed: 'settlementPaymentReversed',
  quote_requested: 'quoteRequested',
  quote_closed: 'quoteClosed',
  quote_submitted: 'quoteSubmitted',
  quote_declined: 'quoteDeclined',
  quote_withdrawn: 'quoteWithdrawn',
  claim_opened: 'claimOpened',
  claim_resolved: 'claimResolved',
  claim_disputed: 'claimDisputed',
  claim_decided: 'claimDecided',
  claim_withdrawn: 'claimWithdrawn',
} as const satisfies Record<TemplateKey, string>;

export const DELIVERY_STATUSES = [
  'queued',
  'sending',
  'sent',
  'failed',
  'skipped',
] as const satisfies readonly DeliveryStatus[];
export const isDeliveryStatus = (value: unknown): value is DeliveryStatus =>
  typeof value === 'string' && (DELIVERY_STATUSES as readonly string[]).includes(value);

export const BADGE_OF_DELIVERY_STATUS = {
  queued: 'warning',
  sending: 'warning',
  sent: 'success',
  failed: 'destructive',
  skipped: 'neutral',
} as const satisfies Record<DeliveryStatus, string>;

export const REVIEW_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const satisfies readonly ReviewStatus[];
export const isReviewStatus = (value: unknown): value is ReviewStatus =>
  typeof value === 'string' && (REVIEW_STATUSES as readonly string[]).includes(value);

export const MAX_TEMPLATE_DESCRIPTION_LENGTH = 300;
export const MAX_SUBJECT_LENGTH = 200;
export const MAX_BODY_LENGTH = 4000;
export const MAX_WHATSAPP_NAME_LENGTH = 512;

// The template editor

/** The per-language fields; the form names them `translations.<lang>.<field>`, as the API's pointers do. */
export const TRANSLATION_FIELDS = [
  'subject',
  'body',
  'whatsapp.templateName',
  'whatsapp.languageCode',
  'whatsapp.reviewStatus',
  'whatsapp.parameters',
] as const;
export type TemplateTranslationField = (typeof TRANSLATION_FIELDS)[number];

export const translationField = (language: string, field: TemplateTranslationField): string =>
  `translations.${language}.${field}`;

/** Flat, keyed by form field name; `enabled` is 'true' or '', `channels` the codes joined by commas. */
export type TemplateValues = Record<string, string>;

/** Meta's placeholders take the message's values in order; staff type them one per line or comma-separated. */
export const parametersText = (parameters: readonly string[]): string => parameters.join(', ');

export function parametersFrom(text: string | undefined): string[] {
  return (text ?? '')
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

export function templateValuesOf(template: NotificationTemplate): TemplateValues {
  const values: TemplateValues = {
    description: template.description,
    enabled: template.enabled ? 'true' : '',
    channels: template.channels.join(','),
  };
  for (const [language, translation] of Object.entries(template.translations)) {
    values[translationField(language, 'subject')] = translation.subject ?? '';
    values[translationField(language, 'body')] = translation.body;
    values[translationField(language, 'whatsapp.templateName')] =
      translation.whatsapp?.templateName ?? '';
    values[translationField(language, 'whatsapp.languageCode')] =
      translation.whatsapp?.languageCode ?? '';
    values[translationField(language, 'whatsapp.reviewStatus')] =
      translation.whatsapp?.reviewStatus ?? 'pending';
    values[translationField(language, 'whatsapp.parameters')] = parametersText(
      translation.whatsapp?.parameters ?? [],
    );
  }
  return values;
}

/** The checked channels of a form: one checkbox per channel named `channels`. */
export function channelsFrom(formData: FormData): Channel[] {
  return formData.getAll('channels').filter(isChannel);
}

export function templateValuesFrom(
  formData: FormData,
  languages: readonly string[],
): TemplateValues {
  const text = (key: string): string => {
    const value = formData.get(key);
    return typeof value === 'string' ? value : '';
  };
  const values: TemplateValues = {
    description: text('description').trim(),
    enabled: formData.get('enabled') === null ? '' : 'true',
    channels: channelsFrom(formData).join(','),
  };
  for (const language of languages) {
    for (const field of TRANSLATION_FIELDS) {
      const key = translationField(language, field);
      values[key] = field === 'body' ? text(key) : text(key).trim();
    }
  }
  return values;
}

export const channelsOf = (values: TemplateValues): Channel[] =>
  (values.channels ?? '').split(',').filter(isChannel);

interface TranslationBody {
  subject: string | null;
  body: string;
  whatsapp: {
    templateName: string;
    languageCode: string;
    reviewStatus: ReviewStatus;
    parameters: string[];
  } | null;
}

/**
 * The PUT body. A language whose body is empty is left out, which removes its translation; a
 * WhatsApp block is sent only when it names a Meta template, else null. Sends the `version`
 * the form was rendered with, so a stale edit answers 409 instead of overwriting.
 */
export function templateBody(
  values: TemplateValues,
  languages: readonly string[],
  version: number,
) {
  const translations: Record<string, TranslationBody> = {};
  for (const language of languages) {
    const body = values[translationField(language, 'body')] ?? '';
    if (body.trim() === '') continue;
    const subject = trimmed(values[translationField(language, 'subject')]);
    const templateName = trimmed(values[translationField(language, 'whatsapp.templateName')]);
    const reviewStatus = values[translationField(language, 'whatsapp.reviewStatus')];
    translations[language] = {
      subject: subject === '' ? null : subject,
      body,
      whatsapp:
        templateName === ''
          ? null
          : {
              templateName,
              languageCode: trimmed(values[translationField(language, 'whatsapp.languageCode')]),
              reviewStatus: isReviewStatus(reviewStatus) ? reviewStatus : 'pending',
              parameters: parametersFrom(values[translationField(language, 'whatsapp.parameters')]),
            },
    };
  }
  const description = trimmed(values.description);
  return {
    ...(description !== '' && { description }),
    enabled: values.enabled === 'true',
    channels: channelsOf(values),
    translations,
    version,
  };
}

/** The languages the editor shows: the platform's, plus any the template already has text in. */
export function editorLanguages(
  template: NotificationTemplate,
  order: readonly string[],
): string[] {
  const extra = Object.keys(template.translations).filter((code) => !order.includes(code));
  return [...order, ...extra.sort()];
}

/** The values the preview form sends: one text per parameter, empty ones left to the API's samples. */
export function previewBody(
  language: string,
  params: readonly string[],
  formData: FormData,
): { language: string; values?: Record<string, string> } {
  const values: Record<string, string> = {};
  for (const param of params) {
    const value = formData.get(`values.${param}`);
    if (typeof value === 'string' && value.trim() !== '') values[param] = value.trim();
  }
  return { language, ...(Object.keys(values).length > 0 && { values }) };
}

// The delivery log

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const uuidOf = (query: Query, key: string): string | undefined => {
  const value = first(query, key);
  return UUID.test(value) ? value.toLowerCase() : undefined;
};

export interface DeliveryFilter {
  readonly userId?: string;
  readonly status?: DeliveryStatus;
  readonly channel?: Channel;
  readonly templateKey?: TemplateKey;
  /** The previous page's `nextCursor`. */
  readonly before?: string;
}

/** The log's filters from the page's query string; a value the API would refuse is left out. */
export function deliveryFilterFrom(query: Query): DeliveryFilter {
  const status = first(query, 'status');
  const channel = first(query, 'channel');
  const templateKey = first(query, 'templateKey');
  const userId = uuidOf(query, 'userId');
  const before = first(query, 'before');
  return {
    ...(userId !== undefined && { userId }),
    ...(isDeliveryStatus(status) && { status }),
    ...(isChannel(channel) && { channel }),
    ...(isTemplateKey(templateKey) && { templateKey }),
    ...(before !== '' && before.length <= 200 && { before }),
  };
}

function href(path: string, entries: Readonly<Record<string, string | undefined>>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
}

export const deliveriesHref = (filter: DeliveryFilter, before?: string): string =>
  href(deliveriesPath(), { ...filter, before });

/** A WhatsApp delivery's body is the template call as JSON; anything else is shown as it is. */
export function whatsAppBodyOf(
  delivery: Pick<Delivery, 'channel' | 'body'>,
): { templateName: string; languageCode: string; parameters: string[] } | undefined {
  if (delivery.channel !== 'whatsapp' || delivery.body === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(delivery.body);
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const record = parsed as Record<string, unknown>;
    if (typeof record.templateName !== 'string' || typeof record.languageCode !== 'string') {
      return undefined;
    }
    const parameters = Array.isArray(record.parameters)
      ? record.parameters.map((value) => String(value))
      : [];
    return { templateName: record.templateName, languageCode: record.languageCode, parameters };
  } catch {
    return undefined;
  }
}

// Test messages

export interface TestMessageValues {
  userId: string;
}

/** The body: the person, and the channels ticked (none ticked = the test template's own). */
export function testMessageBody(values: Partial<TestMessageValues>, channels: readonly Channel[]) {
  return {
    userId: trimmed(values.userId).toLowerCase(),
    ...(channels.length > 0 && { channels: [...channels] }),
  };
}
