import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { Deliveries } from '../application/deliveries.js';

/** The longest the relay waits between ticks while Redis or the database keeps failing. */
const MAX_BACKOFF_MS = 30_000;

/**
 * Hands queued deliveries to the channel jobs, the way the outbox relay hands events to the
 * consumers: rows locked with SKIP LOCKED, the job added and `enqueued_at` set in one
 * transaction, so a crash between the two only repeats a job BullMQ drops as a duplicate.
 * Runs in the worker only.
 */
@Injectable()
export class DeliveryRelay implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(DeliveryRelay.name);
  private loop: Promise<void> | undefined;
  private stopped = false;
  private wake: (() => void) | undefined;

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly deliveries: Deliveries,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.process === 'worker') this.start();
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  start(): void {
    if (this.loop !== undefined) return;
    this.stopped = false;
    this.loop = this.run();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.wake?.();
    await this.loop;
    this.loop = undefined;
  }

  /** One pass; tests call it directly. */
  relayOnce(): Promise<number> {
    return this.deliveries.relayOnce(this.config.relayBatchSize);
  }

  private async run(): Promise<void> {
    const stopped = (): boolean => this.stopped;
    let backoff = this.config.relayIntervalMs;
    while (!stopped()) {
      let delay = this.config.relayIntervalMs;
      try {
        const handed = await this.relayOnce();
        backoff = this.config.relayIntervalMs;
        if (handed > 0) this.logger.log({ msg: 'deliveries handed to channel jobs', handed });
        if (handed >= this.config.relayBatchSize) delay = 0;
      } catch (error) {
        this.logger.warn({ msg: 'delivery relay tick failed', err: error, retryInMs: backoff });
        delay = backoff;
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      }
      if (stopped()) break;
      await this.pause(delay);
    }
  }

  private pause(ms: number): Promise<void> {
    if (ms === 0) return Promise.resolve();
    const controller = new AbortController();
    this.wake = () => {
      controller.abort();
    };
    return sleep(ms, undefined, { signal: controller.signal })
      .catch(() => undefined)
      .finally(() => {
        this.wake = undefined;
      });
  }
}
