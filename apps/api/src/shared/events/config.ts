import type { ProcessName } from '../logging/pino-options.js';

export const EVENTS_CONFIG = Symbol('EventsConfig');

export interface EventsConfig {
  /** Only the worker runs the relay and the consumers. */
  readonly process: ProcessName;
  /** How long the relay waits after a tick that found nothing (default 1 s). */
  readonly relayIntervalMs: number;
  /** Outbox rows one tick takes per module. */
  readonly relayBatchSize: number;
}

export interface EventsOptions {
  readonly process: ProcessName;
  readonly relayIntervalMs?: number;
  readonly relayBatchSize?: number;
}

export function eventsConfig(options: EventsOptions): EventsConfig {
  return {
    process: options.process,
    relayIntervalMs: options.relayIntervalMs ?? 1_000,
    relayBatchSize: options.relayBatchSize ?? 100,
  };
}
