import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { JOBS_CONFIG, type JobsConfig } from './config.js';

/**
 * One BullMQ queue per name for the life of the process, opened on first use so the API starts
 * without Redis. Producers fail fast while Redis is unreachable (no offline queue): the relay
 * then leaves events in the outbox and tries again on its next tick.
 */
@Injectable()
export class Queues implements OnApplicationShutdown {
  private readonly queues = new Map<string, Queue<unknown>>();

  constructor(@Inject(JOBS_CONFIG) private readonly config: JobsConfig) {}

  get(name: string): Queue<unknown> {
    const existing = this.queues.get(name);
    if (existing) return existing;
    const queue = new Queue<unknown>(name, {
      connection: { ...this.config.redis, enableOfflineQueue: false },
      prefix: this.config.prefix,
      defaultJobOptions: this.config.defaultJobOptions,
    });
    this.queues.set(name, queue);
    return queue;
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    this.queues.clear();
  }
}
