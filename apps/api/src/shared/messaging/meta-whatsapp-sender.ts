import {
  type MessageSender,
  type OutboundMessage,
  ProviderError,
  scrubProviderText,
  type SendResult,
} from './messages.js';

export interface MetaWhatsAppConfig {
  /** A system user token of the WhatsApp Business account. */
  readonly accessToken: string;
  /** The sending number's id at Meta. */
  readonly phoneNumberId: string;
  /** The Graph API version, such as `v21.0`. */
  readonly apiVersion: string;
  readonly baseUrl?: string | undefined;
}

export const META_GRAPH_URL = 'https://graph.facebook.com';

interface GraphError {
  readonly error?: { readonly code?: number; readonly type?: string; readonly message?: string };
}

interface GraphMessages {
  readonly messages?: readonly { readonly id?: string }[];
}

/**
 * WhatsApp through Meta's Cloud API: a template message per delivery. Meta reviews every
 * template and its translations; the module sends a translation only once its review status is
 * approved. The business verification, number and templates are set up by hand at Meta.
 */
export class MetaWhatsAppSender implements MessageSender {
  constructor(
    private readonly config: MetaWhatsAppConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: OutboundMessage, signal?: AbortSignal): Promise<SendResult> {
    if (message.channel !== 'whatsapp') throw new Error('Meta sends WhatsApp only');
    const url = `${this.config.baseUrl ?? META_GRAPH_URL}/${this.config.apiVersion}/${this.config.phoneNumberId}/messages`;
    const body = {
      messaging_product: 'whatsapp',
      to: message.to.replace(/^\+/u, ''),
      type: 'template',
      template: {
        name: message.templateName,
        language: { code: message.languageCode },
        components:
          message.parameters.length === 0
            ? []
            : [
                {
                  type: 'body',
                  parameters: message.parameters.map((text) => ({ type: 'text', text })),
                },
              ],
      },
    };
    const response = await this.fetchFn(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      ...(signal === undefined ? {} : { signal }),
    });
    if (!response.ok) {
      const failure = (await response.json().catch(() => ({}))) as GraphError;
      const detail = [
        `HTTP ${String(response.status)}`,
        failure.error?.code === undefined ? undefined : `code ${String(failure.error.code)}`,
        failure.error?.type,
        failure.error?.message === undefined ? undefined : scrubProviderText(failure.error.message),
      ]
        .filter((part) => part !== undefined)
        .join(' ');
      throw new ProviderError('whatsapp', detail);
    }
    const answer = (await response.json()) as GraphMessages;
    return { providerMessageId: answer.messages?.[0]?.id ?? null };
  }
}
