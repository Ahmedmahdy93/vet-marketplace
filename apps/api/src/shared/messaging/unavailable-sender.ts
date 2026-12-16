import { Logger } from '@nestjs/common';
import {
  type MessageChannel,
  type MessageSender,
  type OutboundMessage,
  ProviderUnavailableError,
  type SendResult,
} from './messages.js';

/** Until a provider is set up for the channel: every send fails, and the caller decides what that means. */
export class UnavailableSender implements MessageSender {
  private readonly logger = new Logger(UnavailableSender.name);

  constructor(private readonly channel: MessageChannel) {}

  send(message: OutboundMessage): Promise<SendResult> {
    this.logger.warn({
      msg: `${message.channel} not sent: no provider is set up (${this.channel.toUpperCase()}_PROVIDER)`,
    });
    return Promise.reject(new ProviderUnavailableError(this.channel));
  }
}
