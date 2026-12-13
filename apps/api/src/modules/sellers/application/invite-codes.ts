import { createHash, randomBytes } from 'node:crypto';

/** 128 random bits as 22 URL-safe characters: guessing one is hopeless, and it fits in a link. */
export const INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export function newInviteCode(): string {
  return randomBytes(16).toString('base64url');
}

/** Only the hash is stored; a database read gives no way in. */
export function hashInviteCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}
