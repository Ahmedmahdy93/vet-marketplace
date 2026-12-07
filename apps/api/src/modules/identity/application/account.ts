import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type {
  PasswordHasher,
  ProfileChanges,
  SessionsRepository,
  UsersRepository,
} from './ports.js';
import { type Profile, profileOf } from './profile.js';

/** What a signed-in user does with their own account. */
export class Account {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly hasher: PasswordHasher,
    private readonly uow: UnitOfWork,
  ) {}

  async profile(principal: Principal): Promise<Profile> {
    const user = await this.users.findById(principal.userId);
    if (user === undefined || user.status === 'erased')
      throw new DomainError('common.unauthenticated');
    return profileOf(user, await this.users.staffRoleOf(user.id));
  }

  async update(principal: Principal, changes: ProfileChanges): Promise<Profile> {
    return this.uow.run(async () => {
      const user = await this.users.update(principal.userId, changes);
      return profileOf(user, await this.users.staffRoleOf(user.id));
    });
  }

  /** Other sessions are signed out: whoever changes the password keeps only this device. */
  async changePassword(
    principal: Principal,
    input: { currentPassword: string; newPassword: string },
    now: Date = new Date(),
  ): Promise<void> {
    const current = await this.users.findPasswordHash(principal.userId);
    if (current === undefined) throw new DomainError('common.unauthenticated');
    const ok = current !== null && (await this.hasher.verify(current, input.currentPassword));
    if (!ok) throw new DomainError('identity.current_password_wrong');
    const passwordHash = await this.hasher.hash(input.newPassword);
    await this.uow.run(async () => {
      await this.users.setPasswordHash(principal.userId, passwordHash);
      await this.sessions.revokeUserSessions(
        principal.userId,
        'password_change',
        now,
        principal.sessionId,
      );
    });
  }

  async signOut(principal: Principal, everywhere: boolean, now: Date = new Date()): Promise<void> {
    await this.uow.run(() =>
      everywhere
        ? this.sessions.revokeUserSessions(principal.userId, 'sign_out', now)
        : this.sessions.revokeSession(principal.sessionId, 'sign_out', now),
    );
  }
}
