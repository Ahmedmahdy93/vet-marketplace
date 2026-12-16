export { ConsoleSender } from './console-sender.js';
export {
  type EmailMessage,
  isMessageChannel,
  MESSAGE_CHANNELS,
  type MessageChannel,
  type MessageSender,
  type OutboundMessage,
  ProviderError,
  ProviderUnavailableError,
  scrubProviderText,
  type SendResult,
  type SmsMessage,
  type WhatsAppMessage,
} from './messages.js';
export { MessagingModule } from './messaging.module.js';
export {
  META_GRAPH_URL,
  type MetaWhatsAppConfig,
  MetaWhatsAppSender,
} from './meta-whatsapp-sender.js';
export {
  BREAKER_FAILURES,
  BREAKER_OPEN_MS,
  isCircuitOpen,
  PROVIDER_TIMEOUT_MS,
  type ResilienceOptions,
  ResilientSender,
} from './resilience.js';
export { MESSAGE_SENDERS, type MessageSenders, messageSendersFromEnv } from './senders.js';
export { type SesConfig, SesEmailSender } from './ses-email-sender.js';
export { UnavailableSender } from './unavailable-sender.js';
