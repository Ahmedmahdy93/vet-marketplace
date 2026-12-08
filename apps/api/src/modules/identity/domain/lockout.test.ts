import { describe, expect, it } from 'vitest';
import { LOCKOUT_POLICY, lockedFor, recordFailure } from './lockout.js';

const t0 = new Date('2026-12-07T10:00:00Z');
const at = (seconds: number): Date => new Date(t0.getTime() + seconds * 1000);

describe('lockouts', () => {
  it('locks after five failures inside the window', () => {
    let lockout = recordFailure(undefined, t0);
    expect(lockout).toMatchObject({ failedAttempts: 1, firstFailedAt: t0, lockedUntil: null });
    for (let i = 1; i < LOCKOUT_POLICY.maxAttempts; i++)
      lockout = recordFailure(lockout, at(i * 60));
    expect(lockout.failedAttempts).toBe(5);
    expect(lockout.lockedUntil).toEqual(at(4 * 60 + LOCKOUT_POLICY.lockSeconds));
    expect(lockedFor(lockout, at(5 * 60))).toBe(LOCKOUT_POLICY.lockSeconds - 60);
    expect(lockedFor(lockout, at(4 * 60 + LOCKOUT_POLICY.lockSeconds))).toBe(0);
  });

  it('starts counting again once the window has passed', () => {
    const old = recordFailure(undefined, t0);
    const later = recordFailure(old, at(LOCKOUT_POLICY.windowSeconds + 1));
    expect(later).toMatchObject({
      failedAttempts: 1,
      firstFailedAt: at(LOCKOUT_POLICY.windowSeconds + 1),
    });
    expect(lockedFor(undefined, t0)).toBe(0);
    expect(lockedFor(later, t0)).toBe(0);
  });
});
