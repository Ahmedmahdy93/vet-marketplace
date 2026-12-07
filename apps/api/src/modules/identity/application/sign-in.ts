import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { parseIdentifier } from '../domain/identifier.js';
import { lockedFor, recordFailure } from '../domain/lockout.js';
import type { LockoutsRepository, PasswordHasher, UsersRepository, ClientInfo } from './ports.js';
import type { SessionOpener, SignedIn } from './sessions.js';
import { identifierHash } from './tokens.js';

export interface SignInInput {
  readonly identifier: string;
  readonly password: string;
}

/**
 * Email or phone plus password. A wrong password, an unknown identifier and a malformed one
 * all answer 401 `identity.invalid_credentials` after the same amount of work; failures are
 * counted per identifier in their own transaction and lock it after five in 15 minutes.
 */
export class SignIn {
  constructor(
    private readonly users: UsersRepository,
    private readonly lockouts: LockoutsRepository,
    private readonly hasher: PasswordHasher,
    private readonly uow: UnitOfWork,
    private readonly opener: SessionOpener,
  ) {}

  async run(input: SignInInput, client: ClientInfo, now: Date = new Date()): Promise<SignedIn> {
    const identifier = parseIdentifier(input.identifier);
    if (identifier === undefined) {
      await this.hasher.verifyNothing();
      throw new DomainError('identity.invalid_credentials');
    }
    const key = identifierHash(identifier);
    const lockout = await this.lockouts.find(key);
    const retryAfterSeconds = lockedFor(lockout, now);
    if (retryAfterSeconds > 0) {
      throw new DomainError('identity.too_many_attempts', { retryAfterSeconds });
    }

    const user = await this.users.findByIdentifier(identifier);
    const passwordOk =
      user?.passwordHash !== null && user?.passwordHash !== undefined
        ? await this.hasher.verify(user.passwordHash, input.password)
        : await this.hasher.verifyNothing().then(() => false);
    if (user === undefined || !passwordOk) {
      // Kept even though the sign-in fails: its own transaction.
      await this.uow.run(() => this.lockouts.save(key, recordFailure(lockout, now)), {
        propagation: 'requires_new',
      });
      throw new DomainError('identity.invalid_credentials');
    }
    if (user.status === 'suspended') throw new DomainError('identity.account_suspended');

    return this.uow.run(async () => {
      if (lockout !== undefined) await this.lockouts.clear(key);
      return this.opener.open(user, client, now);
    });
  }
}
