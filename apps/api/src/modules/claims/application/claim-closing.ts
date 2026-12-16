import type { ClaimCommands } from './claim-commands.js';
import type { ClaimsRepository } from './ports.js';

/** Answers one run closes at most; the next run takes the rest. */
export const CLOSING_BATCH = 200;

/**
 * The clock's side of claims (the worker's `claims.close` job): a store's answer the buyer did not
 * dispute within `DISPUTE_DAYS` stands, so the claim closes as the system with `claims.ClaimClosed`
 * (which Commission credits). Each claim runs in its own transaction under its lock; one someone
 * moved meanwhile is left as it is.
 */
export class ClaimClosing {
  constructor(
    private readonly claims: ClaimsRepository,
    private readonly commands: ClaimCommands,
  ) {}

  async closeStanding(now: Date = new Date()): Promise<number> {
    const standing = await this.claims.standing(now, CLOSING_BATCH);
    let closed = 0;
    for (const claim of standing) {
      if ((await this.commands.closeStanding(claim.id, now)) !== undefined) closed += 1;
    }
    return closed;
  }
}
