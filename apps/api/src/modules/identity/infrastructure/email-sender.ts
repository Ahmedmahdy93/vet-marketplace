import type { MessageSender } from '../../../shared/messaging/index.js';
import type { EmailMessage, EmailSender } from '../application/ports.js';

/** Identity's email port on the shared sender (`EMAIL_PROVIDER`): reset codes. */
export class ChannelEmailSender implements EmailSender {
  constructor(private readonly sender: MessageSender) {}

  async send(message: EmailMessage): Promise<void> {
    await this.sender.send({
      channel: 'email',
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}
