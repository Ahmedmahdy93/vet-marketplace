import { def } from './definition.js';

/** Errors any module can raise, mapped from the status table in the architecture doc. */
export const common = {
  /** Unreadable request: bad JSON, wrong encoding. */
  malformed_request: def(400),
  idempotency_key_missing: def(400),
  /** The Idempotency-Key header is not 8 to 255 visible ASCII characters. */
  idempotency_key_invalid: def(400),
  /** No valid token. Sent with `WWW-Authenticate: Bearer`. */
  unauthenticated: def(401),
  /** The caller sees the resource, but their role or account state forbids the action. */
  forbidden: def(403),
  /** Missing, or owned by another organization or seller. */
  not_found: def(404),
  /** The record changed since it was read. */
  version_conflict: def(409),
  /** Another request with the same key is still running. Sent with `Retry-After`. */
  idempotency_key_in_use: def<{ retryAfterSeconds: number }>(409),
  payload_too_large: def<{ maxBytes: number }>(413),
  unsupported_media_type: def(415),
  /** Invalid fields; every problem is listed in `errors`. */
  validation_failed: def<{ count: number }>(422),
  idempotency_key_reused: def(422),
  /** Rate limit hit. Sent with `Retry-After`. */
  rate_limited: def<{ retryAfterSeconds: number }>(429),
  /** Anything unexpected. The message is generic; the request id is the support code. */
  internal_error: def(500),
  /** A dependency is down, busy or timed out. Sent with `Retry-After`. */
  service_unavailable: def<{ retryAfterSeconds: number }>(503),
} as const;
