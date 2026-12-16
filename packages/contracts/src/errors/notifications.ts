import { def } from './definition.js';

/** Errors of the Notifications module: message templates, their translations and deliveries. */
export const notifications = {
  /** A template cannot be enabled, or a translation saved, with these gaps; `errors` lists each one by pointer. */
  template_incomplete: def(422),
  /** The person has no address for this channel (no email, no phone), so nothing can be sent there. */
  no_address_for_channel: def<{ channel: string }>(422),
  /** Only a failed delivery can be sent again. */
  delivery_not_failed: def<{ status: string }>(409),
} as const;
