import { describe, expect, it } from 'vitest';
import { OTP_POLICY, type OtpCode, otpRetryAfter, otpUsable } from './otp.js';

const now = new Date('2026-12-07T12:00:00Z');
const secondsAgo = (seconds: number): Date => new Date(now.getTime() - seconds * 1000);

describe('otpRetryAfter', () => {
  it('allows the first code, and another once a minute has passed', () => {
    expect(otpRetryAfter([], now)).toBe(0);
    expect(otpRetryAfter([secondsAgo(60)], now)).toBe(0);
    expect(otpRetryAfter([secondsAgo(600)], now)).toBe(0);
  });

  it('asks to wait the rest of the minute after a code', () => {
    expect(otpRetryAfter([secondsAgo(10)], now)).toBe(50);
    expect(otpRetryAfter([secondsAgo(59.5)], now)).toBe(1);
  });

  it('allows five codes an hour, then waits until the oldest is an hour old', () => {
    const four = [3000, 2400, 1800, 1200].map(secondsAgo);
    expect(otpRetryAfter(four, now)).toBe(0);
    const five = [...four, secondsAgo(600)];
    expect(otpRetryAfter(five, now)).toBe(600);
    const stale = [secondsAgo(3700), ...four];
    expect(otpRetryAfter(stale, now)).toBe(0);
  });
});

describe('otpUsable', () => {
  const fresh: OtpCode = {
    id: 'code-1',
    codeHash: 'x'.repeat(64),
    createdAt: secondsAgo(30),
    expiresAt: new Date(now.getTime() + 570_000),
    wrongAttempts: 0,
    usedAt: null,
  };

  it('accepts a fresh, unused code with tries left', () => {
    expect(otpUsable(fresh, now)).toBe(true);
    expect(otpUsable({ ...fresh, wrongAttempts: OTP_POLICY.maxWrongAttempts - 1 }, now)).toBe(true);
  });

  it('rejects a missing, used, expired or dead code', () => {
    expect(otpUsable(undefined, now)).toBe(false);
    expect(otpUsable({ ...fresh, usedAt: secondsAgo(1) }, now)).toBe(false);
    expect(otpUsable({ ...fresh, expiresAt: now }, now)).toBe(false);
    expect(otpUsable({ ...fresh, wrongAttempts: OTP_POLICY.maxWrongAttempts }, now)).toBe(false);
  });
});
