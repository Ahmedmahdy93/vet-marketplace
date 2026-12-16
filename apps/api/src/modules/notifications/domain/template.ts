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
  readonly sample: Readonly<Record<string, string | number>>;
}

const STORE = { storeName: 'Nile Vet Supplies' };
const CLINIC = { organizationName: 'Maadi Vet Clinic' };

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
} as const satisfies Record<string, MessageKind>;

export type TemplateKey = keyof typeof MESSAGE_KINDS;
export const TEMPLATE_KEYS = Object.keys(MESSAGE_KINDS) as readonly TemplateKey[];

export function isTemplateKey(value: string): value is TemplateKey {
  return Object.hasOwn(MESSAGE_KINDS, value);
}

export function messageKind(key: TemplateKey): MessageKind {
  return MESSAGE_KINDS[key];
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
