import { z } from 'zod';
import { DELIVERY_STATUSES, SKIP_REASONS } from '../domain/delivery.js';
import { CHANNELS, TEMPLATE_KEYS, WHATSAPP_REVIEW_STATUSES } from '../domain/template.js';

const LANGUAGE_CODE = /^[a-z]{2}$/u;

export const ChannelSchema = z.enum(CHANNELS).meta({
  description: 'How a message goes out: sms, whatsapp or email.',
});

const whatsappShape = {
  templateName: z
    .string()
    .regex(/^[a-z0-9_]{1,512}$/u)
    .meta({ description: "The template's name at Meta." }),
  languageCode: z
    .string()
    .regex(/^[a-z]{2}(_[A-Z]{2})?$/u)
    .meta({ description: "Meta's language code, such as ar_EG or en_US." }),
  reviewStatus: z.enum(WHATSAPP_REVIEW_STATUSES),
  parameters: z
    .array(z.string().regex(/^[a-z][A-Za-z0-9]{0,59}$/u))
    .max(20)
    .meta({ description: "The message's values the template's placeholders take, in order." }),
};

export const WhatsAppTemplateInput = z.strictObject(whatsappShape).meta({
  id: 'WhatsAppTemplateInput',
  description: 'The Meta template that carries this translation on WhatsApp.',
});

export const WhatsAppTemplateResponse = z.object(whatsappShape).meta({ id: 'WhatsAppTemplate' });

export const TemplateTranslationInput = z
  .strictObject({
    subject: z.string().min(1).max(200).nullable().optional().meta({
      description: 'The email subject; required for the email channel of an enabled template.',
    }),
    body: z
      .string()
      .min(1)
      .max(4000)
      .meta({ description: 'An ICU message: the text of the SMS and the email.' }),
    whatsapp: WhatsAppTemplateInput.nullable().optional(),
  })
  .meta({ id: 'NotificationTemplateTranslationInput' });

export const TemplateTranslationResponse = z
  .object({
    subject: z.string().nullable(),
    body: z.string(),
    whatsapp: WhatsAppTemplateResponse.nullable(),
  })
  .meta({ id: 'NotificationTemplateTranslation' });

export const TemplateKeyParam = z.enum(TEMPLATE_KEYS);

export const TemplateResponse = z
  .object({
    key: z.enum(TEMPLATE_KEYS),
    description: z.string(),
    enabled: z.boolean(),
    channels: z.array(ChannelSchema),
    params: z
      .array(z.string())
      .meta({ description: 'The values the message carries, which its texts may use as {name}.' }),
    translations: z
      .record(z.string().regex(LANGUAGE_CODE), TemplateTranslationResponse)
      .meta({ description: 'Keyed by language code.' }),
    version: z.int().min(1),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'NotificationTemplate' });

export const TemplateListResponse = z.object({ templates: z.array(TemplateResponse) });

export const UpdateTemplateRequest = z.strictObject({
  description: z.string().min(1).max(300).optional(),
  enabled: z.boolean(),
  channels: z.array(ChannelSchema).max(CHANNELS.length),
  translations: z.record(z.string().regex(LANGUAGE_CODE), TemplateTranslationInput).meta({
    description:
      'Every translation the template keeps, keyed by language code: one left out is removed.',
  }),
  version: z.int().min(1).meta({ description: 'The version read; 409 when stale.' }),
});

export const PreviewRequest = z.strictObject({
  language: z.string().regex(LANGUAGE_CODE),
  values: z
    .record(z.string(), z.union([z.string(), z.number()]))
    .optional()
    .meta({ description: "Values for the text; the message kind's samples fill the rest." }),
});

export const MessagePreviewResponse = z
  .object({
    languageCode: z.string(),
    subject: z.string().nullable(),
    body: z.string(),
    whatsapp: z
      .object({
        templateName: z.string(),
        languageCode: z.string(),
        parameters: z.array(z.string()),
      })
      .nullable(),
  })
  .meta({ id: 'MessagePreview' });

export const DeliveryResponse = z
  .object({
    id: z.uuid(),
    eventId: z.uuid(),
    eventType: z.string(),
    userId: z.uuid(),
    channel: ChannelSchema,
    templateKey: z.string(),
    languageCode: z.string(),
    recipient: z
      .string()
      .nullable()
      .meta({ description: 'The address, masked; null once the person is erased.' }),
    subject: z.string().nullable(),
    body: z.string().nullable().meta({
      description: 'The text sent. WhatsApp: the template name, language and values, as JSON.',
    }),
    status: z.enum(DELIVERY_STATUSES),
    skipReason: z.enum(SKIP_REASONS).nullable(),
    error: z.string().nullable(),
    providerMessageId: z.string().nullable(),
    attempts: z.int().min(0),
    createdAt: z.iso.datetime({ offset: true }),
    enqueuedAt: z.iso.datetime({ offset: true }).nullable(),
    sentAt: z.iso.datetime({ offset: true }).nullable(),
    failedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .meta({ id: 'Delivery' });

export const DeliveryListQuery = z.strictObject({
  userId: z.uuid().optional(),
  status: z.enum(DELIVERY_STATUSES).optional(),
  channel: ChannelSchema.optional(),
  templateKey: z.enum(TEMPLATE_KEYS).optional(),
  before: z.uuid().optional().meta({ description: "The previous page's nextCursor." }),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const DeliveryListResponse = z.object({
  deliveries: z.array(DeliveryResponse),
  nextCursor: z.uuid().nullable().meta({
    description: 'Send as `before` for older deliveries; null on the last page.',
  }),
});

export const DeliveryIdParam = z.uuid();

export const TestMessageRequest = z.strictObject({
  userId: z.uuid(),
  channels: z
    .array(ChannelSchema)
    .min(1)
    .max(CHANNELS.length)
    .optional()
    .meta({ description: "The channels to try; the test template's own when left out." }),
});

export const TestMessageResponse = z
  .object({ deliveries: z.array(DeliveryResponse) })
  .meta({ id: 'TestMessageResult' });
