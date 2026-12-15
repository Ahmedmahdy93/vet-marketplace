import type { MessageSender } from '../../../shared/messaging/index.js';
import type { SmsMessage, SmsSender } from '../application/ports.js';

/** Identity's SMS port on the shared sender (`SMS_PROVIDER`): sign-in and reset codes. */
export class ChannelSmsSender implements SmsSender {
  constructor(private readonly sender: MessageSender) {}

  async send(message: SmsMessage): Promise<void> {
    await this.sender.send({ channel: 'sms', to: message.to, text: message.text });
  }
}
