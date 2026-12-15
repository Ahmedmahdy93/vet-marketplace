import { Injectable } from '@nestjs/common';
import { Queues } from '../../../shared/jobs/index.js';
import type { DeliveryQueue } from '../application/ports.js';
import type { Delivery } from '../domain/delivery.js';
import type { Channel } from '../domain/template.js';

/** One queue per channel, so an open breaker on one provider pauses that channel alone (architecture doc, "External providers and jobs"). */
export function sendQueue(channel: Channel): string {
  return `notifications.send.${channel}`;
}

export interface SendJobData {
  readonly deliveryId: string;
}

/** The job id carries the time the relay took the row, so a staff retry gets a job of its own. */
export function sendJobId(delivery: Delivery, enqueuedAt: Date): string {
  return `${delivery.id}-${String(enqueuedAt.getTime())}`;
}

@Injectable()
export class BullDeliveryQueue implements DeliveryQueue {
  constructor(private readonly queues: Queues) {}

  async enqueue(delivery: Delivery, enqueuedAt: Date): Promise<void> {
    const data: SendJobData = { deliveryId: delivery.id };
    await this.queues
      .get(sendQueue(delivery.channel))
      .add('send', data, { jobId: sendJobId(delivery, enqueuedAt) });
  }
}
