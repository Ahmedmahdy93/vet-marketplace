import {
  BrokenCircuitError,
  circuitBreaker,
  ConsecutiveBreaker,
  handleAll,
  type IPolicy,
  timeout,
  TimeoutStrategy,
  wrap,
} from 'cockatiel';
import type { MessageSender, OutboundMessage, SendResult } from './messages.js';

/** A provider gets this long per call (architecture doc, "External providers and jobs"). */
export const PROVIDER_TIMEOUT_MS = 5_000;
/** Consecutive failures that open the breaker, and how long it stays open. */
export const BREAKER_FAILURES = 5;
export const BREAKER_OPEN_MS = 30_000;

export interface ResilienceOptions {
  readonly timeoutMs?: number | undefined;
  readonly failures?: number | undefined;
  readonly openMs?: number | undefined;
}

/**
 * A sender behind cockatiel policies (architecture doc, "Adapters"): a time limit per call and a
 * circuit breaker that opens for 30 s after five failures in a row, so a provider outage fails
 * fast instead of holding every job. Retries are not here: BullMQ retries the job.
 */
export class ResilientSender implements MessageSender {
  private readonly policy: IPolicy;

  constructor(
    private readonly inner: MessageSender,
    options: ResilienceOptions = {},
  ) {
    const breaker = circuitBreaker(handleAll, {
      halfOpenAfter: options.openMs ?? BREAKER_OPEN_MS,
      breaker: new ConsecutiveBreaker(options.failures ?? BREAKER_FAILURES),
    });
    const limit = timeout(options.timeoutMs ?? PROVIDER_TIMEOUT_MS, TimeoutStrategy.Aggressive);
    this.policy = wrap(breaker, limit);
  }

  send(message: OutboundMessage): Promise<SendResult> {
    return this.policy.execute(({ signal }) => this.inner.send(message, signal));
  }
}

/** The breaker is open: the provider has been failing and nothing is tried for a while. */
export function isCircuitOpen(error: unknown): boolean {
  return error instanceof BrokenCircuitError;
}
