import { describe, expect, it } from 'vitest';
import { SinkRefusedError } from '../domain/sink.js';
import { analyticsSinkFromEnv, ConsoleSink, NoSink, PostHogSink } from './posthog-sink.js';

const settings = {
  apiHost: 'https://eu.i.posthog.com',
  appHost: 'https://eu.posthog.com',
  projectKey: 'phc_test',
  projectId: '4242',
  personalApiKey: 'phx_secret_key',
};

interface Sent {
  readonly url: string;
  readonly init: RequestInit;
}

const bodyOf = (sent: Sent | undefined): unknown =>
  JSON.parse(typeof sent?.init.body === 'string' ? sent.init.body : 'null');

function fakeFetch(status: number, sent: Sent[]): typeof fetch {
  return (input, init = {}) => {
    sent.push({ url: input instanceof Request ? input.url : String(input), init });
    return Promise.resolve(new Response(status === 204 ? null : '{"status":1}', { status }));
  };
}

const capture = {
  kind: 'capture' as const,
  eventId: '0193a5c0-0000-7000-8000-000000000001',
  event: 'checkout_completed' as const,
  distinctId: '0193a5c0-0000-7000-8000-000000000002',
  properties: {
    checkout_id: 'c',
    organization_id: 'o',
    order_count: 1,
    line_count: 2,
    payment_methods: ['cod'],
  },
  occurredAt: new Date('2026-12-16T10:00:00Z'),
};

describe('PostHogSink', () => {
  it('captures with the domain event id as the uuid and without geolocating our server', async () => {
    const sent: Sent[] = [];
    await new PostHogSink(settings, fakeFetch(200, sent)).deliver(capture);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe('https://eu.i.posthog.com/i/v0/e/');
    expect(bodyOf(sent[0])).toEqual({
      api_key: 'phc_test',
      event: 'checkout_completed',
      distinct_id: capture.distinctId,
      uuid: capture.eventId,
      timestamp: '2026-12-16T10:00:00.000Z',
      properties: { ...capture.properties, $lib: 'vet-api', $geoip_disable: true },
    });
    expect(JSON.stringify(sent[0]?.init.headers)).not.toContain('phx_secret_key');
  });

  it('deletes a person and their events with the personal key', async () => {
    const sent: Sent[] = [];
    await new PostHogSink(settings, fakeFetch(202, sent)).deliver({
      kind: 'delete_person',
      eventId: capture.eventId,
      distinctId: capture.distinctId,
      occurredAt: capture.occurredAt,
    });
    expect(sent[0]?.url).toBe('https://eu.posthog.com/api/projects/4242/persons/bulk_delete/');
    expect(bodyOf(sent[0])).toEqual({
      distinct_ids: [capture.distinctId],
      delete_events: true,
    });
    expect(sent[0]?.init.headers).toMatchObject({ authorization: 'Bearer phx_secret_key' });
  });

  it('tells a refusal from a failure worth retrying', async () => {
    await expect(new PostHogSink(settings, fakeFetch(400, [])).deliver(capture)).rejects.toThrow(
      SinkRefusedError,
    );
    const outage = new PostHogSink(settings, fakeFetch(503, [])).deliver(capture);
    await expect(outage).rejects.toThrow('PostHog answered 503');
    await expect(outage).rejects.not.toThrow(SinkRefusedError);
  });
});

describe('analyticsSinkFromEnv', () => {
  it('sends nothing unless a sink is named', () => {
    expect(analyticsSinkFromEnv({})).toBeInstanceOf(NoSink);
    expect(analyticsSinkFromEnv({}).enabled).toBe(false);
    expect(analyticsSinkFromEnv({ ANALYTICS_SINK: 'console' })).toBeInstanceOf(ConsoleSink);
  });

  it('wants every PostHog setting, and names the missing ones without their values', () => {
    expect(
      analyticsSinkFromEnv({
        ANALYTICS_SINK: 'posthog',
        POSTHOG_PROJECT_KEY: 'phc_abc',
        POSTHOG_PROJECT_ID: '12',
        POSTHOG_PERSONAL_API_KEY: 'phx_0123456789',
      }),
    ).toBeInstanceOf(PostHogSink);
    expect(() =>
      analyticsSinkFromEnv({ ANALYTICS_SINK: 'posthog', POSTHOG_PROJECT_KEY: 'phc_abc' }),
    ).toThrow('Analytics sink settings are invalid: POSTHOG_PROJECT_ID, POSTHOG_PERSONAL_API_KEY');
    expect(() => analyticsSinkFromEnv({ ANALYTICS_SINK: 'segment' })).toThrow(
      'Analytics sink settings are invalid',
    );
  });
});
