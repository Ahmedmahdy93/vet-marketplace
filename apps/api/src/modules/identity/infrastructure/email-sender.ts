import { Logger } from '@nestjs/common';
import type { EmailMessage, EmailSender } from '../application/ports.js';

/** Until Amazon SES is wired in (notifications work): every send fails, and the caller decides what that means. */
export class UnavailableEmailSender implements EmailSender {
  private readonly logger = new Logger(UnavailableEmailSender.name);

  send(): Promise<void> {
    this.logger.warn({ msg: 'Email not sent: no provider is set up (EMAIL_PROVIDER)' });
    return Promise.reject(new Error('No email provider is set up'));
  }
}

/** Local development only: prints the message instead of sending it. */
export class ConsoleEmailSender implements EmailSender {
  constructor(private readonly out: NodeJS.WritableStream = process.stdout) {}

  send(message: EmailMessage): Promise<void> {
    this.out.write(`[email] to ${message.to}: ${message.subject}\n${message.text}\n`);
    return Promise.resolve();
  }
}

/** EMAIL_PROVIDER: `none` (default) or `console` (never in production). Amazon SES is a later class here. */
export function emailSenderFromEnv(env: NodeJS.ProcessEnv = process.env): EmailSender {
  const provider = env.EMAIL_PROVIDER ?? 'none';
  switch (provider) {
    case 'none':
      return new UnavailableEmailSender();
    case 'console':
      if (env.NODE_ENV === 'production') {
        throw new Error('EMAIL_PROVIDER=console prints reset codes; not in production');
      }
      return new ConsoleEmailSender();
    default:
      throw new Error(`Unknown EMAIL_PROVIDER "${provider}"`);
  }
}
