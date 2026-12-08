import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Identifier } from '../domain/identifier.js';
import { OTP_POLICY, type OtpCode } from '../domain/otp.js';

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

/** A six-digit SMS code, with leading zeros. */
export function newOtpCode(): string {
  return randomInt(0, 10 ** OTP_POLICY.codeLength)
    .toString()
    .padStart(OTP_POLICY.codeLength, '0');
}

/** Salted by the code's id, so equal codes never share a hash. */
export function otpCodeHash(codeId: string, code: string): string {
  return createHash('sha256').update(`${codeId}:${code}`, 'utf8').digest('hex');
}

/** Whether `given` is the code behind the stored hash, compared in constant time. */
export function otpCodeMatches(stored: OtpCode, given: string): boolean {
  const expected = Buffer.from(stored.codeHash, 'hex');
  const actual = Buffer.from(otpCodeHash(stored.id, given), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
