import type { MessageSender, OutboundMessage, SendResult } from './messages.js';

/** Local development and tests: prints the message instead of sending it. Refused in production. */
export class ConsoleSender implements MessageSender {
  private sent = 0;

  constructor(private readonly out: NodeJS.WritableStream = process.stdout) {}

  send(message: OutboundMessage): Promise<SendResult> {
    this.sent += 1;
    switch (message.channel) {
      case 'email':
        this.out.write(`[email] to ${message.to}: ${message.subject}\n${message.text}\n`);
        break;
      case 'sms':
        this.out.write(`[sms] to ${message.to}: ${message.text}\n`);
        break;
      case 'whatsapp':
        this.out.write(
          `[whatsapp] to ${message.to}: template ${message.templateName} (${message.languageCode}) ${JSON.stringify(message.parameters)}\n`,
        );
        break;
    }
    return Promise.resolve({ providerMessageId: `console-${String(this.sent)}` });
  }
}
