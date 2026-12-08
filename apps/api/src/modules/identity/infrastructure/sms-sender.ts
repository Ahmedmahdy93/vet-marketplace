import { Logger } from '@nestjs/common';
import type { SmsMessage, SmsSender } from '../application/ports.js';

/** Until a provider is contracted (Phase 6): every send fails, so a code request answers 503. */
export class UnavailableSmsSender implements SmsSender {
  private readonly logger = new Logger(UnavailableSmsSender.name);

  send(): Promise<void> {
    this.logger.warn({ msg: 'SMS not sent: no provider is set up (SMS_PROVIDER)' });
    return Promise.reject(new Error('No SMS provider is set up'));
  }
}

/** Local development only: prints the message instead of sending it. */
export class ConsoleSmsSender implements SmsSender {
  constructor(private readonly out: NodeJS.WritableStream = process.stdout) {}

  send(message: SmsMessage): Promise<void> {
    this.out.write(`[sms] to ${message.to}: ${message.text}\n`);
    return Promise.resolve();
  }
}

/** SMS_PROVIDER: `none` (default) or `console` (never in production). A real provider is a later class here. */
export function smsSenderFromEnv(env: NodeJS.ProcessEnv = process.env): SmsSender {
  const provider = env.SMS_PROVIDER ?? 'none';
  switch (provider) {
    case 'none':
      return new UnavailableSmsSender();
    case 'console':
      if (env.NODE_ENV === 'production') {
        throw new Error('SMS_PROVIDER=console prints sign-in codes; not in production');
      }
      return new ConsoleSmsSender();
    default:
      throw new Error(`Unknown SMS_PROVIDER "${provider}"`);
  }
}
