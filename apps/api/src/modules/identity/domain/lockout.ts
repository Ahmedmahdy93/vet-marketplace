/**
 * Sign-in lockouts (see "API" in the architecture doc): failed attempts are counted per
 * identifier, and too many in a short time lock that identifier for a while. The count
 * restarts once the window has passed.
 */
export interface LockoutPolicy {
  readonly maxAttempts: number;
  readonly windowSeconds: number;
  readonly lockSeconds: number;
}

export const LOCKOUT_POLICY: LockoutPolicy = {
  maxAttempts: 5,
  windowSeconds: 15 * 60,
  lockSeconds: 15 * 60,
};

export interface Lockout {
  readonly failedAttempts: number;
  readonly firstFailedAt: Date;
  readonly lastFailedAt: Date;
  readonly lockedUntil: Date | null;
}

/** Seconds left on the lock, or 0 when sign-in may be tried. */
export function lockedFor(lockout: Lockout | undefined, now: Date): number {
  if (lockout?.lockedUntil === null || lockout?.lockedUntil === undefined) return 0;
  return Math.max(0, Math.ceil((lockout.lockedUntil.getTime() - now.getTime()) / 1000));
}

/** The lockout after one more failure. */
export function recordFailure(
  current: Lockout | undefined,
  now: Date,
  policy: LockoutPolicy = LOCKOUT_POLICY,
): Lockout {
  const windowStart = now.getTime() - policy.windowSeconds * 1000;
  const inWindow = current !== undefined && current.firstFailedAt.getTime() >= windowStart;
  const failedAttempts = inWindow ? current.failedAttempts + 1 : 1;
  return {
    failedAttempts,
    firstFailedAt: inWindow ? current.firstFailedAt : now,
    lastFailedAt: now,
    lockedUntil:
      failedAttempts >= policy.maxAttempts
        ? new Date(now.getTime() + policy.lockSeconds * 1000)
        : null,
  };
}
