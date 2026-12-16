import type { MemberRole } from './seller.js';

/** How long an invite code works. Owners pass it on by WhatsApp or in person; a week covers a holiday. */
export const INVITE_TTL_DAYS = 7;

/** Open invites one seller may have at a time. */
export const MAX_OPEN_INVITES = 20;

export interface Invite {
  readonly id: string;
  readonly sellerId: string;
  /** The role the person gets on joining. */
  readonly role: MemberRole;
  /** The owner or staff member who made it. */
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly acceptedBy: string | null;
  readonly acceptedAt: Date | null;
  readonly revokedAt: Date | null;
}

export type InviteStatus = 'open' | 'accepted' | 'revoked' | 'expired';

export function inviteStatus(invite: Invite, now: Date): InviteStatus {
  if (invite.acceptedAt !== null) return 'accepted';
  if (invite.revokedAt !== null) return 'revoked';
  return invite.expiresAt > now ? 'open' : 'expired';
}
