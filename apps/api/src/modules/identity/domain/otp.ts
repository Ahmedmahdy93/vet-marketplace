/**
 * One-time codes (see "API" in the architecture doc): sign-in by SMS behind the `sms_otp`
 * switch, and password resets by SMS or email. A six-digit code per request, one request a
 * minute and five an hour per identifier and purpose, ten minutes to use it, five wrong tries,
 * and each code works once.
 */
export const OTP_PURPOSES = ['sign_in', 'password_reset'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const OTP_POLICY = {
  codeLength: 6,
  ttlSeconds: 10 * 60,
  resendAfterSeconds: 60,
  maxCodesPerHour: 5,
  maxWrongAttempts: 5,
} as const;

const HOUR_MS = 60 * 60 * 1000;

export interface OtpCode {
  readonly id: string;
  readonly codeHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly wrongAttempts: number;
  readonly usedAt: Date | null;
}

/** Seconds to wait before another code may be sent to this phone, or 0; `sentAt` are the last hour's requests. */
export function otpRetryAfter(sentAt: readonly Date[], now: Date): number {
  let wait = 0;
  const withinHour: number[] = [];
  for (const at of sentAt) {
    const sinceSeconds = (now.getTime() - at.getTime()) / 1000;
    if (sinceSeconds < OTP_POLICY.resendAfterSeconds) {
      wait = Math.max(wait, Math.ceil(OTP_POLICY.resendAfterSeconds - sinceSeconds));
    }
    if (sinceSeconds * 1000 < HOUR_MS) withinHour.push(at.getTime());
  }
  if (withinHour.length >= OTP_POLICY.maxCodesPerHour) {
    const oldest = Math.min(...withinHour);
    wait = Math.max(wait, Math.ceil((oldest + HOUR_MS - now.getTime()) / 1000));
  }
  return wait;
}

/** Whether the code may still be tried: unused, not expired, and not dead from wrong tries. */
export function otpUsable(code: OtpCode | undefined, now: Date): code is OtpCode {
  if (code === undefined) return false;
  return (
    code.usedAt === null &&
    code.expiresAt.getTime() > now.getTime() &&
    code.wrongAttempts < OTP_POLICY.maxWrongAttempts
  );
}
