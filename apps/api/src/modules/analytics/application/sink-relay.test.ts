import { describe, expect, it } from 'vitest';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  type PendingSinkEvent,
  type SinkDelivery,
  SinkRefusedError,
  type SkipReason,
} from '../domain/sink.js';
import type { AnalyticsSink, FailureReporter, SinkRepository } from './ports.js';
import { SinkRelay } from './sink-relay.js';

const uow: UnitOfWork = { run: (work) => work() };

class MemoryRows implements Pick<
  SinkRepository,
  'due' | 'markSent' | 'markSkipped' | 'markFailed' | 'recordFailure' | 'status' | 'isErased'
> {
  readonly outcomes = new Map<string, string>();
  readonly attempts = new Map<string, number>();
  constructor(
    private readonly rows: PendingSinkEvent[],
    private readonly erased: readonly string[] = [],
  ) {}

  isErased(userId: string): Promise<boolean> {
    return Promise.resolve(this.erased.includes(userId));
  }

  due(limit: number): Promise<readonly PendingSinkEvent[]> {
    return Promise.resolve(
      this.rows.filter((row) => !this.outcomes.has(row.eventId)).slice(0, limit),
    );
  }
  markSent(eventId: string): Promise<void> {
    this.outcomes.set(eventId, 'sent');
    return Promise.resolve();
  }
  markSkipped(eventId: string, reason: SkipReason): Promise<void> {
    this.outcomes.set(eventId, `skipped:${reason}`);
    return Promise.resolve();
  }
  markFailed(eventId: string): Promise<void> {
    this.outcomes.set(eventId, 'failed');
    return Promise.resolve();
  }
  recordFailure(eventId: string): Promise<number> {
    const attempts = (this.attempts.get(eventId) ?? 0) + 1;
    this.attempts.set(eventId, attempts);
    return Promise.resolve(attempts);
  }
  status() {
    return Promise.resolve({ pending: 0, failed: 0, oldestPendingAt: null });
  }
}

class FakeSink implements AnalyticsSink {
  readonly delivered: SinkDelivery[] = [];
  constructor(
    readonly enabled: boolean,
    private readonly answer: (delivery: SinkDelivery) => Error | undefined = () => undefined,
  ) {}
  deliver(delivery: SinkDelivery): Promise<void> {
    const error = this.answer(delivery);
    if (error !== undefined) return Promise.reject(error);
    this.delivered.push(delivery);
    return Promise.resolve();
  }
}

class Reporter implements FailureReporter {
  readonly reports: unknown[] = [];
  report(error: unknown): void {
    this.reports.push(error);
  }
}

const at = new Date('2026-12-16T10:00:00Z');
const capture = (eventId: string, distinctId: string, attempts = 0): PendingSinkEvent => ({
  kind: 'capture',
  eventId,
  event: 'user_registered',
  distinctId,
  properties: {
    method: 'password',
    platform: 'web',
    language: 'ar',
    first_touch_source: null,
    first_touch_medium: null,
    first_touch_campaign: null,
    first_touch_referrer_domain: null,
  },
  occurredAt: at,
  attempts,
});
const deletion = (eventId: string, distinctId: string): PendingSinkEvent => ({
  kind: 'delete_person',
  eventId,
  distinctId,
  occurredAt: at,
  attempts: 0,
});

function relay(
  rows: MemoryRows,
  sink: AnalyticsSink,
  consenting: string[],
  reporter = new Reporter(),
) {
  const consent = { isGranted: (userId: string) => Promise.resolve(consenting.includes(userId)) };
  return new SinkRelay(rows as unknown as SinkRepository, sink, consent, uow, reporter);
}

describe('SinkRelay', () => {
  it('sends captures only for people who accepted analytics, and deletions for anyone', async () => {
    const rows = new MemoryRows([
      capture('e1', 'mona'),
      capture('e2', 'omar'),
      deletion('e3', 'omar'),
    ]);
    const sink = new FakeSink(true);
    const run = await relay(rows, sink, ['mona']).runDue();
    expect(run).toEqual({ sent: 2, skipped: 1, failed: 0, interrupted: false });
    expect(rows.outcomes).toEqual(
      new Map([
        ['e1', 'sent'],
        ['e2', 'skipped:no_consent'],
        ['e3', 'sent'],
      ]),
    );
    expect(sink.delivered.map((delivery) => delivery.eventId)).toEqual(['e1', 'e3']);
  });

  it('skips a capture of a person erased while it waited, and still deletes them', async () => {
    const rows = new MemoryRows([capture('e1', 'mona'), deletion('e2', 'mona')], ['mona']);
    const sink = new FakeSink(true);
    const run = await relay(rows, sink, ['mona']).runDue();
    expect(run).toEqual({ sent: 1, skipped: 1, failed: 0, interrupted: false });
    expect(rows.outcomes).toEqual(
      new Map([
        ['e1', 'skipped:erased'],
        ['e2', 'sent'],
      ]),
    );
  });

  it('skips every row while no sink is configured', async () => {
    const rows = new MemoryRows([capture('e1', 'mona'), deletion('e2', 'mona')]);
    const run = await relay(rows, new FakeSink(false), ['mona']).runDue();
    expect(run.skipped).toBe(2);
    expect([...rows.outcomes.values()]).toEqual(['skipped:sink_off', 'skipped:sink_off']);
  });

  it('fails a refused row for good and goes on', async () => {
    const reporter = new Reporter();
    const rows = new MemoryRows([capture('e1', 'mona'), capture('e2', 'mona')]);
    const sink = new FakeSink(true, (delivery) =>
      delivery.eventId === 'e1' ? new SinkRefusedError('PostHog answered 400') : undefined,
    );
    const run = await relay(rows, sink, ['mona'], reporter).runDue();
    expect(run).toEqual({ sent: 1, skipped: 0, failed: 1, interrupted: false });
    expect(rows.outcomes.get('e1')).toBe('failed');
    expect(reporter.reports).toHaveLength(1);
  });

  it('stops at the first outage, and reports a row once it used ten tries', async () => {
    const reporter = new Reporter();
    const rows = new MemoryRows([capture('e1', 'mona', 9), capture('e2', 'mona')]);
    const sink = new FakeSink(true, () => new Error('PostHog answered 503'));
    rows.attempts.set('e1', 9);
    const run = await relay(rows, sink, ['mona'], reporter).runDue();
    expect(run).toEqual({ sent: 0, skipped: 0, failed: 0, interrupted: true });
    expect(rows.attempts.get('e1')).toBe(10);
    expect(rows.attempts.has('e2')).toBe(false);
    expect(reporter.reports).toHaveLength(1);
    // The eleventh failure is not reported again.
    await relay(rows, sink, ['mona'], reporter).runDue();
    expect(reporter.reports).toHaveLength(1);
  });
});
