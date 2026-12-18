import { DomainError } from '@vet/contracts';
import type { Language } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import { parseIdentifier } from '../domain/identifier.js';
import type { Consents } from './consents.js';
import type { ClientInfo, EventPublisher, PasswordHasher, UsersRepository } from './ports.js';

export interface SignUpInput {
  readonly identifier: string;
  readonly password: string;
  readonly name?: string | undefined;
  readonly preferredLanguage?: Language | undefined;
}

/**
 * Creates the account, or, when the email or phone is already taken, tells the owner instead
 * (see "API" in the architecture doc: the response is the same either way, so nobody can
 * learn who has an account). The caller then signs in. A new account takes the device's consent
 * choices at once (X-Visitor-Id), so the registration's own server event already finds them.
 */
export class SignUp {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly consents: Pick<Consents, 'adoptVisitorChoices'>,
  ) {}

  async run(
    input: SignUpInput,
    client: ClientInfo,
    requestLanguage: Language,
    now: Date = new Date(),
  ): Promise<void> {
    const identifier = parseIdentifier(input.identifier);
    if (identifier === undefined) throw new DomainError('identity.invalid_identifier');
    // Hashing takes about 50 ms of CPU: done before the transaction, not inside it.
    const passwordHash = await this.hasher.hash(input.password);
    const preferredLanguage = input.preferredLanguage ?? requestLanguage;
    const name = input.name?.trim() ?? null;

    await this.uow.run(async () => {
      const existing = await this.users.findByIdentifier(identifier);
      if (existing !== undefined) {
        // Notifications will message the account's owner; the event carries no contact details.
        await this.events.publish({
          type: 'identity.SignUpRepeated',
          aggregateType: 'sign_up',
          aggregateId: uuidv7(),
          sequenceNumber: 1,
          payload: { userId: existing.id, platform: client.platform },
        });
        return;
      }
      const user = await this.users.insert({
        identifier,
        passwordHash,
        name: name === '' ? null : name,
        preferredLanguage,
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
      });
      await this.events.publish({
        type: 'identity.UserRegistered',
        aggregateType: 'user',
        aggregateId: user.id,
        sequenceNumber: user.version,
        payload: {
          userId: user.id,
          method: 'password',
          hasEmail: user.email !== null,
          hasPhone: user.phone !== null,
          preferredLanguage: user.preferredLanguage,
          platform: client.platform,
          firstTouch: client.firstTouch,
        },
      });
      // Only for the account just made: an existing one never takes a stranger's choices.
      if (client.visitorId !== null) {
        await this.consents.adoptVisitorChoices(client.visitorId, user.id, client.platform, now);
      }
    });
  }
}
