import { type DynamicModule, Module } from '@nestjs/common';
import { MESSAGE_SENDERS, messageSendersFromEnv } from './senders.js';

/**
 * The message providers (SMS, WhatsApp, email). `forRoot` goes once in AppModule and
 * WorkerModule; Identity and Notifications bind ports of their own to `MESSAGE_SENDERS`.
 * Tests replace it with a sender that keeps what was sent.
 */
@Module({})
export class MessagingModule {
  static forRoot(): DynamicModule {
    return {
      module: MessagingModule,
      global: true,
      providers: [{ provide: MESSAGE_SENDERS, useFactory: () => messageSendersFromEnv() }],
      exports: [MESSAGE_SENDERS],
    };
  }
}
