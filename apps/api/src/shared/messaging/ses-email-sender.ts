import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import {
  type MessageSender,
  type OutboundMessage,
  ProviderError,
  scrubProviderText,
  type SendResult,
} from './messages.js';

export interface SesConfig {
  readonly region: string;
  /** The verified sender, such as `no-reply@store.example` or `Store <no-reply@store.example>`. */
  readonly from: string;
  /** An SES configuration set for bounce and complaint tracking; optional. */
  readonly configurationSet?: string | undefined;
}

/** Email through Amazon SES (architecture doc, "Infrastructure": email is SES). The task role grants ses:SendEmail. */
export class SesEmailSender implements MessageSender {
  private readonly client: SESv2Client;

  constructor(
    private readonly config: SesConfig,
    client?: SESv2Client,
  ) {
    this.client = client ?? new SESv2Client({ region: config.region });
  }

  async send(message: OutboundMessage, signal?: AbortSignal): Promise<SendResult> {
    if (message.channel !== 'email') throw new Error('SES sends email only');
    try {
      const result = await this.client.send(
        new SendEmailCommand({
          FromEmailAddress: this.config.from,
          Destination: { ToAddresses: [message.to] },
          ...(this.config.configurationSet === undefined
            ? {}
            : { ConfigurationSetName: this.config.configurationSet }),
          Content: {
            Simple: {
              Subject: { Data: message.subject, Charset: 'UTF-8' },
              Body: { Text: { Data: message.text, Charset: 'UTF-8' } },
            },
          },
        }),
        signal === undefined ? {} : { abortSignal: signal },
      );
      return { providerMessageId: result.MessageId ?? null };
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') {
        throw new ProviderError('email', `${error.name}: ${scrubProviderText(error.message)}`);
      }
      throw error;
    }
  }
}
