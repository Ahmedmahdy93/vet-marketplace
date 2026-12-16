import { describe, expect, it } from 'vitest';
import {
  amountsOf,
  datesOf,
  flattenTemplate,
  MESSAGE_KINDS,
  messageKind,
  TEMPLATE_KEYS,
  templateGaps,
  type TemplateTranslation,
  type WhatsAppTemplate,
} from './template.js';

const ar = (over: Partial<TemplateTranslation> = {}): TemplateTranslation => ({
  languageCode: 'ar',
  subject: 'تمت الموافقة على {storeName}',
  body: 'مرحباً {storeName}',
  whatsapp: null,
  ...over,
});
const en = (over: Partial<TemplateTranslation> = {}): TemplateTranslation => ({
  languageCode: 'en',
  subject: '{storeName} is approved',
  body: 'Welcome {storeName}',
  whatsapp: null,
  ...over,
});
const approved: WhatsAppTemplate = {
  templateName: 'seller_approved',
  languageCode: 'ar_EG',
  reviewStatus: 'approved',
  parameters: ['storeName'],
};

describe('templateGaps', () => {
  const kind = MESSAGE_KINDS.seller_approved;

  it('accepts a complete enabled template', () => {
    expect(
      templateGaps(
        { enabled: true, channels: ['email', 'sms'], translations: [ar(), en()] },
        kind,
        ['ar', 'en'],
      ),
    ).toEqual([]);
  });

  it('rejects a text that does not compile or names a value the message does not carry, even when disabled', () => {
    expect(
      templateGaps(
        {
          enabled: false,
          channels: [],
          translations: [ar({ body: '{storeName' }), en({ subject: '{reason} for {storeName}' })],
        },
        kind,
        ['ar', 'en'],
      ),
    ).toEqual([
      {
        pointer: '/translations/ar/body',
        code: 'validation.invalid_format',
        params: { format: 'ICU message' },
      },
      {
        pointer: '/translations/en/subject',
        code: 'validation.unknown_parameter',
        params: { name: 'reason' },
      },
    ]);
  });

  it('asks an enabled template for every required language, a subject for email and an approved WhatsApp template', () => {
    expect(
      templateGaps(
        {
          enabled: true,
          channels: ['email', 'whatsapp'],
          translations: [ar({ subject: null, whatsapp: { ...approved, reviewStatus: 'pending' } })],
        },
        kind,
        ['ar', 'en'],
      ),
    ).toEqual([
      { pointer: '/translations/ar/subject', code: 'validation.required' },
      { pointer: '/translations/ar/whatsapp/reviewStatus', code: 'validation.invalid_value' },
      { pointer: '/translations/en/body', code: 'validation.required' },
    ]);
  });

  it('checks the WhatsApp placeholder names too', () => {
    expect(
      templateGaps(
        {
          enabled: false,
          channels: ['whatsapp'],
          translations: [ar({ whatsapp: { ...approved, parameters: ['storeName', 'reason'] } })],
        },
        kind,
        ['ar'],
      ),
    ).toEqual([
      {
        pointer: '/translations/ar/whatsapp/parameters/1',
        code: 'validation.unknown_parameter',
        params: { name: 'reason' },
      },
    ]);
  });

  it('does not ask a disabled template to be complete', () => {
    expect(
      templateGaps({ enabled: false, channels: ['email'], translations: [] }, kind, ['ar']),
    ).toEqual([]);
  });

  it('needs no subject or WhatsApp template for SMS alone', () => {
    expect(
      templateGaps(
        {
          enabled: true,
          channels: ['sms'],
          translations: [ar({ subject: null }), en({ subject: null })],
        },
        kind,
        ['ar', 'en'],
      ),
    ).toEqual([]);
  });
});

describe('flattenTemplate', () => {
  it('is one flat record with the languages in order', () => {
    expect(
      flattenTemplate({
        description: 'Sent when a seller is approved',
        enabled: true,
        channels: ['sms', 'email'],
        translations: [en(), ar({ whatsapp: approved })],
      }),
    ).toEqual({
      description: 'Sent when a seller is approved',
      enabled: 'true',
      channels: 'email,sms',
      'subject.ar': 'تمت الموافقة على {storeName}',
      'body.ar': 'مرحباً {storeName}',
      'whatsapp.ar': 'seller_approved ar_EG approved [storeName]',
      'subject.en': '{storeName} is approved',
      'body.en': 'Welcome {storeName}',
      'whatsapp.en': null,
    });
  });
});

describe('MESSAGE_KINDS', () => {
  it('gives every value a sample, and lists amounts and dates among the values', () => {
    for (const key of TEMPLATE_KEYS) {
      const kind = messageKind(key);
      expect(Object.keys(kind.sample).sort(), key).toEqual([...kind.params].sort());
      for (const name of amountsOf(kind)) {
        expect(kind.params, key).toContain(name);
        expect(kind.sample[name], key).toMatch(/^[0-9]+\.[0-9]{2}$/);
      }
      for (const name of datesOf(kind)) {
        expect(kind.params, key).toContain(name);
        expect(kind.sample[name], key).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
      }
    }
  });
});
