import { def } from './definition.js';

/** Errors of the Sellers module: seller profiles, delivery zones, the team, invites and status. */
export const sellers = {
  /** Not one of Egypt's active governorate codes. */
  unknown_region: def(422),
  /** Not nine digits. */
  invalid_tax_number: def(422),
  /** A delivery fee or minimum order value that is negative or has more than two decimals. */
  invalid_amount: def<{ field: string }>(422),
  /** The same governorate twice in one list of delivery zones. */
  duplicate_delivery_zone: def<{ regionCode: string }>(422),
  /** Only one seller may be the platform's own store. */
  platform_seller_exists: def(409),
  /** The command does not apply to the seller's current status. */
  invalid_status_change: def<{ command: string; status: string }>(409),
  /** Suspending a seller needs a reason the seller can read. */
  suspension_needs_reason: def(422),
  /** A closed seller cannot be changed. */
  seller_closed: def(409),
  /** The only owner cannot become a member or leave. */
  last_owner: def(422),
  /** The caller already belongs to the seller's team. */
  already_member: def(409),
  /** The invite code is unknown, already used, withdrawn or expired. */
  invite_invalid: def(422),
  /** Open invites are capped; withdraw some or wait for them to expire. */
  too_many_invites: def<{ max: number }>(422),
} as const;
