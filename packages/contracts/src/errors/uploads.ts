import { def } from './definition.js';

/**
 * Direct-to-S3 uploads (see "Security", Files, in the architecture doc): the API hands out a
 * signed POST policy, the browser uploads, and the owning module attaches the key.
 */
export const uploads = {
  /** The upload kind does not take this file type. */
  unsupported_content_type: def<{ kind: string; contentType: string }>(422),
  too_large: def<{ maxBytes: number; maxMegabytes: number }>(422),
  /** Object storage is not set up or did not answer. Sent with `Retry-After`. */
  storage_unavailable: def<{ retryAfterSeconds: number }>(503),
} as const;
