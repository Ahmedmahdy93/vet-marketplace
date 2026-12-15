import type { z } from 'zod';
import { type Delivery, maskAddress } from '../domain/delivery.js';
import { isTemplateKey, messageKind, type Template } from '../domain/template.js';
import type { DeliveryResponse, TemplateResponse } from './schemas.js';

export function templateBody(template: Template): z.infer<typeof TemplateResponse> {
  if (!isTemplateKey(template.key)) throw new Error(`Unknown template ${template.key}`);
  return {
    key: template.key,
    description: template.description,
    enabled: template.enabled,
    channels: [...template.channels],
    params: [...messageKind(template.key).params],
    translations: Object.fromEntries(
      template.translations.map((translation) => [
        translation.languageCode,
        {
          subject: translation.subject,
          body: translation.body,
          whatsapp:
            translation.whatsapp === null
              ? null
              : {
                  templateName: translation.whatsapp.templateName,
                  languageCode: translation.whatsapp.languageCode,
                  reviewStatus: translation.whatsapp.reviewStatus,
                  parameters: [...translation.whatsapp.parameters],
                },
        },
      ]),
    ),
    version: template.version,
    updatedAt: template.updatedAt.toISOString(),
  };
}

export function deliveryBody(delivery: Delivery): z.infer<typeof DeliveryResponse> {
  return {
    id: delivery.id,
    eventId: delivery.eventId,
    eventType: delivery.eventType,
    userId: delivery.userId,
    channel: delivery.channel,
    templateKey: delivery.templateKey,
    languageCode: delivery.languageCode,
    recipient: delivery.recipientAddress === null ? null : maskAddress(delivery.recipientAddress),
    subject: delivery.subject,
    body: delivery.body,
    status: delivery.status,
    skipReason: delivery.skipReason,
    error: delivery.error,
    providerMessageId: delivery.providerMessageId,
    attempts: delivery.attempts,
    createdAt: delivery.createdAt.toISOString(),
    enqueuedAt: delivery.enqueuedAt?.toISOString() ?? null,
    sentAt: delivery.sentAt?.toISOString() ?? null,
    failedAt: delivery.failedAt?.toISOString() ?? null,
  };
}
