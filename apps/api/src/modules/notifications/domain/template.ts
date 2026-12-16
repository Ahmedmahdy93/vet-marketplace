import type { DomainErrorItem } from '@vet/contracts';
import type { Language } from '@vet/i18n';
import { compileError, messageArguments } from './render.js';

/** The ways a message goes out (spec: SMS and WhatsApp, email optional; push later). */
export const CHANNELS = ['sms', 'whatsapp', 'email'] as const;
export type Channel = (typeof CHANNELS)[number];

export function isChannel(value: string): value is Channel {
  return (CHANNELS as readonly string[]).includes(value);
}

/** Meta reviews every WhatsApp template; only an approved one can be sent. */
export const WHATSAPP_REVIEW_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type WhatsAppReviewStatus = (typeof WHATSAPP_REVIEW_STATUSES)[number];

export function isWhatsAppReviewStatus(value: string): value is WhatsAppReviewStatus {
  return (WHATSAPP_REVIEW_STATUSES as readonly string[]).includes(value);
}

/** Meta's language codes for ours: the default when a WhatsApp translation is added. */
export const META_LANGUAGE_CODES: Readonly<Record<Language, string>> = { ar: 'ar_EG', en: 'en_US' };

/** The template at Meta that carries this translation on WhatsApp: its name, Meta's language code, its review status and the values its placeholders take, in order. */
export interface WhatsAppTemplate {
  readonly templateName: string;
  readonly languageCode: string;
  readonly reviewStatus: WhatsAppReviewStatus;
  readonly parameters: readonly string[];
}

/** The words in one language: an email subject, the ICU body SMS and email send, and the WhatsApp template when there is one. */
export interface TemplateTranslation {
  readonly languageCode: string;
  readonly subject: string | null;
  readonly body: string;
  readonly whatsapp: WhatsAppTemplate | null;
}

export interface Template {
  readonly key: string;
  /** The row's uuid: the aggregate id of the template's audit events. */
  readonly id: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly channels: readonly Channel[];
  readonly translations: readonly TemplateTranslation[];
  readonly version: number;
  readonly updatedAt: Date;
}

/** What staff may change: the words, the channels and whether it goes out at all. */
export interface TemplateInput {
  readonly enabled: boolean;
  readonly channels: readonly Channel[];
  readonly translations: readonly TemplateTranslation[];
}

/** A message the code sends: the values its text may use, and sample values for the preview. */
export interface MessageKind {
  readonly params: readonly string[];
  /**
   * The values that are amounts of money: the event gives them as decimal strings and each
   * person's text shows them as prices in its own language (`withAmounts` in `render.ts`).
   */
  readonly amounts?: readonly string[];
  /**
   * The values that are Cairo calendar days (`yyyy-mm-dd`) or months (`yyyy-mm`): each person's
   * text shows them written out in its own language (`withDates` in `render.ts`).
   */
  readonly dates?: readonly string[];
  readonly sample: Readonly<Record<string, string | number>>;
}

const STORE = { storeName: 'Nile Vet Supplies' };
const CLINIC = { organizationName: 'Maadi Vet Clinic' };
const ORDER = { orderNumber: '1042-1' };
const PRODUCT = { productName: 'Drontal Plus 20 tablets' };

/**
 * The messages the platform sends (the code decides when, staff decide the words): one row of
 * `notifications.templates` each, seeded by a changeset. A new kind is a line here, a seed and
 * a trigger in `triggers.ts`.
 */
export const MESSAGE_KINDS = {
  seller_approved: { params: ['storeName'], sample: STORE },
  seller_suspended: {
    params: ['storeName', 'reason'],
    sample: { ...STORE, reason: 'The November settlement is overdue' },
  },
  seller_reinstated: { params: ['storeName'], sample: STORE },
  seller_closed: { params: ['storeName'], sample: STORE },
  buyer_verified: { params: ['organizationName'], sample: CLINIC },
  buyer_verification_rejected: { params: ['organizationName'], sample: CLINIC },
  stock_low: {
    params: ['storeName', 'productName', 'available', 'threshold'],
    sample: { ...STORE, productName: 'Drontal Plus 20 tablets', available: 3, threshold: 5 },
  },
  test_message: { params: ['channel'], sample: { channel: 'sms' } },

  // To the seller's team, about an order or its payment.
  order_placed: {
    params: ['orderNumber', 'organizationName', 'lineCount', 'totalDue', 'paymentMethod'],
    amounts: ['totalDue'],
    sample: { ...ORDER, ...CLINIC, lineCount: 3, totalDue: '1285.50', paymentMethod: 'instapay' },
  },
  order_overdue: {
    params: ['orderNumber', 'organizationName', 'kind'],
    sample: { ...ORDER, ...CLINIC, kind: 'not_accepted' },
  },
  order_cancelled_by_buyer: {
    params: ['orderNumber', 'organizationName', 'hasReason', 'reason'],
    sample: { ...ORDER, ...CLINIC, hasReason: 'yes', reason: 'Ordered twice by mistake' },
  },
  order_changed_by_staff: {
    params: ['orderNumber', 'status', 'reason'],
    sample: { ...ORDER, status: 'cancelled', reason: 'The buyer asked us by phone' },
  },
  payment_proof_submitted: {
    params: ['orderNumber', 'organizationName', 'amount'],
    amounts: ['amount'],
    sample: { ...ORDER, ...CLINIC, amount: '1285.50' },
  },
  payment_refund_due: {
    params: ['orderNumber', 'organizationName', 'amount', 'closedReason'],
    amounts: ['amount'],
    sample: { ...ORDER, ...CLINIC, amount: '1285.50', closedReason: 'order_cancelled' },
  },

  // To the buyer: the member who placed the order and the organization's owners.
  order_accepted: {
    params: ['orderNumber', 'storeName', 'totalDue', 'paymentMethod', 'instapayAddress'],
    amounts: ['totalDue'],
    sample: {
      ...ORDER,
      ...STORE,
      totalDue: '1285.50',
      paymentMethod: 'instapay',
      instapayAddress: 'nile.vet@instapay',
    },
  },
  order_rejected: {
    params: ['orderNumber', 'storeName', 'reason'],
    sample: { ...ORDER, ...STORE, reason: 'Out of stock until next week' },
  },
  order_shipped: {
    params: [
      'orderNumber',
      'storeName',
      'hasCourier',
      'courierName',
      'hasTracking',
      'trackingNumber',
    ],
    sample: {
      ...ORDER,
      ...STORE,
      hasCourier: 'yes',
      courierName: 'Bosta',
      hasTracking: 'yes',
      trackingNumber: 'BX-48213',
    },
  },
  order_delivered: { params: ['orderNumber', 'storeName'], sample: { ...ORDER, ...STORE } },
  order_delivery_failed: {
    params: ['orderNumber', 'storeName', 'reason'],
    sample: { ...ORDER, ...STORE, reason: 'Nobody at the clinic' },
  },
  order_cancelled: {
    params: ['orderNumber', 'storeName', 'by', 'reason'],
    sample: { ...ORDER, ...STORE, by: 'seller', reason: 'The courier cannot reach your area' },
  },
  payment_confirmed: {
    params: ['orderNumber', 'storeName', 'amount'],
    amounts: ['amount'],
    sample: { ...ORDER, ...STORE, amount: '1285.50' },
  },
  payment_proof_rejected: {
    params: ['orderNumber', 'storeName', 'amount', 'reason'],
    amounts: ['amount'],
    sample: { ...ORDER, ...STORE, amount: '1285.50', reason: 'No transfer with this reference' },
  },
  payment_refunded: {
    params: ['orderNumber', 'storeName', 'amount', 'hasReference', 'refundReference'],
    amounts: ['amount'],
    sample: {
      ...ORDER,
      ...STORE,
      amount: '1285.50',
      hasReference: 'yes',
      refundReference: 'IPN-7731',
    },
  },

  // To the seller's team, about its monthly statement.
  settlement_issued: {
    params: [
      'storeName',
      'month',
      'lineCount',
      'commissionTotal',
      'adjustmentsTotal',
      'hasAdjustments',
      'vatAmount',
      'totalDue',
      'dueDate',
      'hasAmountDue',
    ],
    amounts: ['commissionTotal', 'adjustmentsTotal', 'vatAmount', 'totalDue'],
    dates: ['month', 'dueDate'],
    sample: {
      ...STORE,
      month: '2027-01',
      lineCount: 12,
      commissionTotal: '642.75',
      adjustmentsTotal: '12.00',
      hasAdjustments: 'yes',
      vatAmount: '91.67',
      totalDue: '746.42',
      dueDate: '2027-02-11',
      hasAmountDue: 'yes',
    },
  },

  // To the seller's team when a statement is found unpaid past its grace, and when staff record
  // a payment against one or reverse it.
  settlement_overdue: {
    params: ['storeName', 'month', 'balance', 'dueDate'],
    amounts: ['balance'],
    dates: ['month', 'dueDate'],
    sample: { ...STORE, month: '2027-01', balance: '746.42', dueDate: '2027-02-11' },
  },
  settlement_payment_recorded: {
    params: ['storeName', 'month', 'amount', 'balance', 'settled'],
    amounts: ['amount', 'balance'],
    dates: ['month'],
    sample: { ...STORE, month: '2027-01', amount: '500.00', balance: '246.42', settled: 'no' },
  },
  settlement_payment_reversed: {
    params: ['storeName', 'month', 'amount', 'balance', 'reason'],
    amounts: ['amount', 'balance'],
    dates: ['month'],
    sample: {
      ...STORE,
      month: '2027-01',
      amount: '500.00',
      balance: '746.42',
      reason: 'Recorded against the wrong statement',
    },
  },

  // Requests for quote: to the store's team when asked and when the buyer closes its quote; to
  // the buyer (the member who asked and the owners) when a store answers, declines or withdraws.
  quote_requested: {
    params: ['requestNumber', 'organizationName', 'itemCount', 'answerBy'],
    dates: ['answerBy'],
    sample: { ...CLINIC, requestNumber: '1001', itemCount: 4, answerBy: '2027-01-21' },
  },
  quote_closed: {
    params: ['requestNumber', 'organizationName', 'why', 'hasReason', 'reason'],
    sample: {
      ...CLINIC,
      requestNumber: '1001',
      why: 'rejected',
      hasReason: 'yes',
      reason: 'We found a closer store',
    },
  },
  quote_submitted: {
    params: ['requestNumber', 'storeName', 'total', 'validUntil', 'revised'],
    amounts: ['total'],
    dates: ['validUntil'],
    sample: {
      ...STORE,
      requestNumber: '1001',
      total: '18450.00',
      validUntil: '2027-01-28',
      revised: 'no',
    },
  },
  quote_declined: {
    params: ['requestNumber', 'storeName', 'hasReason', 'reason'],
    sample: {
      ...STORE,
      requestNumber: '1001',
      hasReason: 'yes',
      reason: 'Out of stock until March',
    },
  },
  quote_withdrawn: {
    params: ['requestNumber', 'storeName'],
    sample: { ...STORE, requestNumber: '1001' },
  },

  // Claims on defective or expired packs: to the store's team when a buyer opens, disputes or
  // withdraws one; to the buyer (the member who opened it and the owners) when the store answers;
  // to both when staff decide. An answer that stands sends nothing more.
  claim_opened: {
    params: [
      'claimNumber',
      'orderNumber',
      'organizationName',
      'productName',
      'kind',
      'quantity',
      'answerBy',
    ],
    dates: ['answerBy'],
    sample: {
      ...ORDER,
      ...CLINIC,
      ...PRODUCT,
      claimNumber: '1001',
      kind: 'defective',
      quantity: 2,
      answerBy: '2027-01-17',
    },
  },
  claim_resolved: {
    params: [
      'claimNumber',
      'orderNumber',
      'storeName',
      'productName',
      'resolution',
      'refundAmount',
      'hasNote',
      'note',
      'disputeBy',
    ],
    amounts: ['refundAmount'],
    dates: ['disputeBy'],
    sample: {
      ...ORDER,
      ...STORE,
      ...PRODUCT,
      claimNumber: '1001',
      resolution: 'refund',
      refundAmount: '240.00',
      hasNote: 'yes',
      note: 'The transfer goes out today',
      disputeBy: '2027-01-24',
    },
  },
  claim_disputed: {
    params: ['claimNumber', 'orderNumber', 'organizationName', 'productName', 'reason'],
    sample: {
      ...ORDER,
      ...CLINIC,
      ...PRODUCT,
      claimNumber: '1001',
      reason: 'The refund does not cover both packs',
    },
  },
  claim_decided: {
    params: ['claimNumber', 'orderNumber', 'productName', 'resolution', 'refundAmount', 'reason'],
    amounts: ['refundAmount'],
    sample: {
      ...ORDER,
      ...PRODUCT,
      claimNumber: '1001',
      resolution: 'refund',
      refundAmount: '240.00',
      reason: 'The photos show both packs expired on delivery',
    },
  },
  claim_withdrawn: {
    params: ['claimNumber', 'orderNumber', 'organizationName', 'productName'],
    sample: { ...ORDER, ...CLINIC, ...PRODUCT, claimNumber: '1001' },
  },
} as const satisfies Record<string, MessageKind>;

export type TemplateKey = keyof typeof MESSAGE_KINDS;
export const TEMPLATE_KEYS = Object.keys(MESSAGE_KINDS) as readonly TemplateKey[];

export function isTemplateKey(value: string): value is TemplateKey {
  return Object.hasOwn(MESSAGE_KINDS, value);
}

export function messageKind(key: TemplateKey): MessageKind {
  return MESSAGE_KINDS[key];
}

/** The kind's amounts of money; none for most kinds. */
export function amountsOf(kind: MessageKind): readonly string[] {
  return kind.amounts ?? [];
}

/** The kind's days and months; none for most kinds. */
export function datesOf(kind: MessageKind): readonly string[] {
  return kind.dates ?? [];
}

function unknownParameter(pointer: string, name: string): DomainErrorItem {
  return { pointer, code: 'validation.unknown_parameter', params: { name } };
}

/**
 * What stops a template from being saved as given (the problem details of 422
 * `notifications.template_incomplete` list each item by pointer). The words themselves must
 * always be right: a text that does not format, or that names a value the message does not
 * carry, would fail at send time. Completeness is asked only of an enabled template: every
 * required language has a body, a subject when email is a channel, and an approved WhatsApp
 * template when WhatsApp is (architecture doc, "Multilingual data").
 */
export function templateGaps(
  input: TemplateInput,
  kind: MessageKind,
  requiredLanguages: readonly string[],
): DomainErrorItem[] {
  const items: DomainErrorItem[] = [];
  const checkText = (pointer: string, source: string, languageCode: string): void => {
    if (compileError(source, languageCode) !== undefined) {
      items.push({ pointer, code: 'validation.invalid_format', params: { format: 'ICU message' } });
      return;
    }
    for (const name of messageArguments(source)) {
      if (!kind.params.includes(name)) items.push(unknownParameter(pointer, name));
    }
  };
  for (const translation of input.translations) {
    const base = `/translations/${translation.languageCode}`;
    checkText(`${base}/body`, translation.body, translation.languageCode);
    if (translation.subject !== null) {
      checkText(`${base}/subject`, translation.subject, translation.languageCode);
    }
    translation.whatsapp?.parameters.forEach((name, index) => {
      if (!kind.params.includes(name)) {
        items.push(unknownParameter(`${base}/whatsapp/parameters/${String(index)}`, name));
      }
    });
  }
  if (!input.enabled) return items;
  for (const languageCode of requiredLanguages) {
    const base = `/translations/${languageCode}`;
    const translation = input.translations.find((row) => row.languageCode === languageCode);
    if (translation === undefined) {
      items.push({ pointer: `${base}/body`, code: 'validation.required' });
      continue;
    }
    if (input.channels.includes('email') && translation.subject === null) {
      items.push({ pointer: `${base}/subject`, code: 'validation.required' });
    }
    if (input.channels.includes('whatsapp')) {
      if (translation.whatsapp === null) {
        items.push({ pointer: `${base}/whatsapp`, code: 'validation.required' });
      } else if (translation.whatsapp.reviewStatus !== 'approved') {
        items.push({ pointer: `${base}/whatsapp/reviewStatus`, code: 'validation.invalid_value' });
      }
    }
  }
  return items;
}

/** The template as one flat record, for the audit log's before and after (the words are not personal data). */
export function flattenTemplate(
  template: TemplateInput & { readonly description: string },
): Record<string, string | number | null> {
  const flat: Record<string, string | number | null> = {
    description: template.description,
    enabled: template.enabled ? 'true' : 'false',
    channels: [...template.channels].sort().join(','),
  };
  for (const translation of [...template.translations].sort((a, b) =>
    a.languageCode.localeCompare(b.languageCode),
  )) {
    const code = translation.languageCode;
    flat[`subject.${code}`] = translation.subject;
    flat[`body.${code}`] = translation.body;
    flat[`whatsapp.${code}`] =
      translation.whatsapp === null
        ? null
        : `${translation.whatsapp.templateName} ${translation.whatsapp.languageCode} ${translation.whatsapp.reviewStatus} [${translation.whatsapp.parameters.join(',')}]`;
  }
  return flat;
}
