import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { SessionSettings, SessionsRepository, UsersRepository } from './ports.js';
import type { SessionOpener, SignedIn } from './sessions.js';
import { hashRefreshToken } from './tokens.js';

/**
 * Trades a refresh token for a new pair. Each token works once: a second use after the grace
 * window means it was copied, and the whole session is revoked (see "API" in the architecture
 * doc). Two refreshes racing within the window only cost the loser a sign-in.
 */
export class RefreshSession {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly uow: UnitOfWork,
    private readonly opener: SessionOpener,
    private readonly settings: SessionSettings,
  ) {}

  async run(refreshToken: string, now: Date = new Date()): Promise<SignedIn> {
    const tokenHash = hashRefreshToken(refreshToken);
    const record = await this.sessions.findRefreshToken(tokenHash);
    if (record === undefined) throw new DomainError('identity.session_expired');
    if (
      record.sessionRevokedAt !== null ||
      record.sessionExpiresAt <= now ||
      record.expiresAt <= now
    ) {
      throw new DomainError('identity.session_expired');
    }
    if (record.usedAt !== null) {
      await this.handleReuse(record.sessionId, record.usedAt, now);
      throw new DomainError('identity.session_expired');
    }
    const user = await this.users.findById(record.userId);
    if (user === undefined || user.status === 'erased')
      throw new DomainError('identity.session_expired');
    if (user.status === 'suspended') throw new DomainError('identity.account_suspended');

    return this.uow.run(async () => {
      const claimed = await this.sessions.claimRefreshToken(tokenHash, now);
      if (!claimed) {
        // Lost a race with another refresh of the same token, which is now used.
        throw new DomainError('identity.session_expired');
      }
      return this.opener.continueSession(user, record.sessionId, now);
    });
  }

  private async handleReuse(sessionId: string, usedAt: Date, now: Date): Promise<void> {
    const ageSeconds = (now.getTime() - usedAt.getTime()) / 1000;
    if (ageSeconds <= this.settings.refreshReuseGraceSeconds) return;
    await this.uow.run(() => this.sessions.revokeSession(sessionId, 'token_reuse', now), {
      propagation: 'requires_new',
    });
  }
}
