import { Logger } from '@nestjs/common';
import { z } from 'zod';
import type { AnalyticsSink } from '../application/ports.js';
import { type SinkDelivery, SinkRefusedError } from '../domain/sink.js';

/** PostHog gets this long per request (architecture doc, "External providers and jobs"). */
export const SINK_TIMEOUT_MS = 5_000;

/** Answers that mean PostHog refused the request itself: sending it again cannot help. */
const REFUSED = new Set([400, 413, 422]);

export interface PostHogSettings {
  /** Where events are captured: `https://eu.i.posthog.com`. */
  readonly apiHost: string;
  /** Where the management API lives, for deleting a person: `https://eu.posthog.com`. */
  readonly appHost: string;
  /** The project's API key (`phc_…`), the same public key the browser uses. */
  readonly projectKey: string;
  readonly projectId: string;
  /** A personal API key with the `person:write` scope, from Secrets Manager. */
  readonly personalApiKey: string;
}

/**
 * PostHog Cloud EU (architecture doc, "Analytics"). Captures go to the capture endpoint with the
 * domain event's id as the uuid, so a resend is dropped there; `$geoip_disable` keeps PostHog
 * from placing the person at our server's address. An erasure deletes the person and their
 * events through the management API.
 */
export class PostHogSink implements AnalyticsSink {
  readonly enabled = true;

  constructor(
    private readonly settings: PostHogSettings,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async deliver(delivery: SinkDelivery): Promise<void> {
    if (delivery.kind === 'capture') {
      await this.post(`${this.settings.apiHost}/i/v0/e/`, {
        api_key: this.settings.projectKey,
        event: delivery.event,
        distinct_id: delivery.distinctId,
        uuid: delivery.eventId,
        timestamp: delivery.occurredAt.toISOString(),
        properties: { ...delivery.properties, $lib: 'vet-api', $geoip_disable: true },
      });
      return;
    }
    await this.post(
      `${this.settings.appHost}/api/projects/${this.settings.projectId}/persons/bulk_delete/`,
      { distinct_ids: [delivery.distinctId], delete_events: true },
      { authorization: `Bearer ${this.settings.personalApiKey}` },
    );
  }

  private async post(
    url: string,
    body: Record<string, unknown>,
    headers: Record<string, string> = {},
  ): Promise<void> {
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SINK_TIMEOUT_MS),
    });
    // The body is never read into an error: it could echo what was sent.
    await response.body?.cancel();
    if (response.ok) return;
    const message = `PostHog answered ${String(response.status)}`;
    if (REFUSED.has(response.status)) throw new SinkRefusedError(message);
    throw new Error(message);
  }
}

/** Local runs: the log shows what would have gone, by event id and name only. */
export class ConsoleSink implements AnalyticsSink {
  readonly enabled = true;
  private readonly logger = new Logger('AnalyticsSink');

  deliver(delivery: SinkDelivery): Promise<void> {
    this.logger.log({
      msg: 'analytics sink (console)',
      kind: delivery.kind,
      event: delivery.kind === 'capture' ? delivery.event : null,
      eventId: delivery.eventId,
    });
    return Promise.resolve();
  }
}

/** No sink configured: the relay skips every row. */
export class NoSink implements AnalyticsSink {
  readonly enabled = false;

  deliver(): Promise<void> {
    return Promise.reject(new Error('No analytics sink is configured'));
  }
}

const envSchema = z.discriminatedUnion('ANALYTICS_SINK', [
  z.object({ ANALYTICS_SINK: z.literal('none') }),
  z.object({ ANALYTICS_SINK: z.literal('console') }),
  z.object({
    ANALYTICS_SINK: z.literal('posthog'),
    POSTHOG_API_HOST: z.url({ protocol: /^https$/ }).default('https://eu.i.posthog.com'),
    POSTHOG_HOST: z.url({ protocol: /^https$/ }).default('https://eu.posthog.com'),
    POSTHOG_PROJECT_KEY: z.string().regex(/^phc_[A-Za-z0-9]+$/),
    POSTHOG_PROJECT_ID: z.string().regex(/^[0-9]+$/),
    POSTHOG_PERSONAL_API_KEY: z.string().min(10),
  }),
]);

/**
 * The sink `ANALYTICS_SINK` names: `none` (the default), `console`, or `posthog`, which needs
 * `POSTHOG_PROJECT_KEY`, `POSTHOG_PROJECT_ID` and the secret `POSTHOG_PERSONAL_API_KEY` and may
 * move the hosts with `POSTHOG_API_HOST` and `POSTHOG_HOST`. A wrong setting stops the process at
 * start-up rather than losing events quietly.
 */
export function analyticsSinkFromEnv(env: NodeJS.ProcessEnv = process.env): AnalyticsSink {
  const parsed = envSchema.safeParse({ ...env, ANALYTICS_SINK: env.ANALYTICS_SINK ?? 'none' });
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Analytics sink settings are invalid: ${fields}`);
  }
  const config = parsed.data;
  switch (config.ANALYTICS_SINK) {
    case 'none':
      return new NoSink();
    case 'console':
      return new ConsoleSink();
    case 'posthog':
      return new PostHogSink({
        apiHost: config.POSTHOG_API_HOST.replace(/\/+$/u, ''),
        appHost: config.POSTHOG_HOST.replace(/\/+$/u, ''),
        projectKey: config.POSTHOG_PROJECT_KEY,
        projectId: config.POSTHOG_PROJECT_ID,
        personalApiKey: config.POSTHOG_PERSONAL_API_KEY,
      });
  }
}
