import { createHash, randomBytes } from 'node:crypto';
import type { Identifier } from '../domain/identifier.js';

/** A refresh token is 256 random bits; only its SHA-256 is stored. */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Lockouts are keyed by this, so the table never holds an address or number. */
export function identifierHash(identifier: Identifier): string {
  return createHash('sha256')
    .update(`${identifier.kind}:${identifier.value}`, 'utf8')
    .digest('hex');
}
