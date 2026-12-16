import { ConsoleSender } from './console-sender.js';
import { type MessageChannel, type MessageSender } from './messages.js';
import { MetaWhatsAppSender } from './meta-whatsapp-sender.js';
import { ResilientSender } from './resilience.js';
import { SesEmailSender } from './ses-email-sender.js';
import { UnavailableSender } from './unavailable-sender.js';

/** One sender per channel, each behind its own breaker. */
export type MessageSenders = Readonly<Record<MessageChannel, MessageSender>>;
export const MESSAGE_SENDERS = Symbol('MessageSenders');

const VARIABLE: Record<MessageChannel, string> = {
  email: 'EMAIL_PROVIDER',
  sms: 'SMS_PROVIDER',
  whatsapp: 'WHATSAPP_PROVIDER',
};

/** The variable's value, or undefined when it is unset or blank. */
function optional(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value === undefined || value === '' ? undefined : value;
}

function required(env: NodeJS.ProcessEnv, name: string, provider: string): string {
  const value = env[name]?.trim();
  if (value === undefined || value === '') {
    throw new Error(`${name} is required with ${provider}`);
  }
  return value;
}

/**
 * The providers, from the environment: `none` (the default) fails every send, `console` prints
 * (refused in production), and the real ones are `ses` for email and `meta` for WhatsApp. SMS
 * has no real provider yet: the plan's launch list has the provider chosen and contracted by
 * the Phase 6 start, and its adapter joins here.
 */
export function messageSendersFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  console: ConsoleSender = new ConsoleSender(),
): MessageSenders {
  const build = (channel: MessageChannel): MessageSender => {
    const provider = env[VARIABLE[channel]] ?? 'none';
    switch (provider) {
      case 'none':
        return new UnavailableSender(channel);
      case 'console':
        if (env.NODE_ENV === 'production') {
          throw new Error(`${VARIABLE[channel]}=console prints messages; not in production`);
        }
        return console;
      case 'ses':
        if (channel !== 'email') throw new Error(`${VARIABLE[channel]}=ses: SES sends email only`);
        return new ResilientSender(
          new SesEmailSender({
            region: required(env, 'AWS_REGION', 'EMAIL_PROVIDER=ses'),
            from: required(env, 'EMAIL_FROM', 'EMAIL_PROVIDER=ses'),
            configurationSet: optional(env, 'EMAIL_CONFIGURATION_SET'),
          }),
        );
      case 'meta':
        if (channel !== 'whatsapp') {
          throw new Error(`${VARIABLE[channel]}=meta: Meta sends WhatsApp only`);
        }
        return new ResilientSender(
          new MetaWhatsAppSender({
            accessToken: required(env, 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PROVIDER=meta'),
            phoneNumberId: required(env, 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_PROVIDER=meta'),
            apiVersion: optional(env, 'WHATSAPP_API_VERSION') ?? 'v21.0',
          }),
        );
      default:
        throw new Error(`Unknown ${VARIABLE[channel]} "${provider}"`);
    }
  };
  return { email: build('email'), sms: build('sms'), whatsapp: build('whatsapp') };
}
