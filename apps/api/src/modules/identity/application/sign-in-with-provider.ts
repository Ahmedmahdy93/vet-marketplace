import { DomainError } from '@vet/contracts';
import type { Language } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { SocialProvider } from '../domain/external-login.js';
import type { Identifier } from '../domain/identifier.js';
import type { User } from '../domain/user.js';
import type {
  ClientInfo,
  EventPublisher,
  ExternalLoginsRepository,
  FeatureSwitchReader,
  IdentityTokenVerifier,
  UsersRepository,
} from './ports.js';
import type { SessionOpener, SignedIn } from './sessions.js';

export interface ProviderSignInInput {
  readonly idToken: string;
  readonly nonce?: string | undefined;
  readonly name?: string | undefined;
}

/**
 * Sign-in with Google or Apple through OpenID Connect (see "API" in the architecture doc),
 * while the `social_login` switch is on. The provider's subject id finds the account; the
 * first time, a verified email joins the account that already has it, or opens a new one, so
 * a person who signed up with a password can also use the button. An unverified email does
 * neither, since anyone could claim it.
 */
export class SignInWithProvider {
  constructor(
    private readonly users: UsersRepository,
    private readonly externalLogins: ExternalLoginsRepository,
    private readonly verifier: IdentityTokenVerifier,
    private readonly features: FeatureSwitchReader,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly opener: SessionOpener,
  ) {}

  async run(
    provider: SocialProvider,
    input: ProviderSignInInput,
    client: ClientInfo,
    requestLanguage: Language,
    now: Date = new Date(),
  ): Promise<SignedIn> {
    await this.features.assertEnabled('social_login');
    // Fetches the provider's keys when needed: a provider call, so before the transaction.
    const identity = await this.verifier.verify(provider, input.idToken, input.nonce);

    return this.uow.run(async () => {
      const linkedUserId = await this.externalLogins.findUserId(provider, identity.subject);
      let user: User;
      if (linkedUserId !== undefined) {
        const linked = await this.users.findById(linkedUserId);
        // Erasure deletes the login row first; this is a race at most.
        if (linked === undefined || linked.status === 'erased') {
          throw new DomainError('identity.invalid_credentials');
        }
        user = linked;
        await this.externalLogins.touch(provider, identity.subject, now);
      } else {
        user = await this.joinOrCreate(provider, identity, input, client, requestLanguage, now);
        await this.externalLogins.link(provider, identity.subject, user.id, now);
      }
      if (user.status === 'suspended') throw new DomainError('identity.account_suspended');
      return this.opener.open(user, client, now);
    });
  }

  private async joinOrCreate(
    provider: SocialProvider,
    identity: { email: string | null; emailVerified: boolean; name: string | null },
    input: ProviderSignInInput,
    client: ClientInfo,
    requestLanguage: Language,
    now: Date,
  ): Promise<User> {
    if (identity.email === null || !identity.emailVerified) {
      throw new DomainError('identity.email_not_verified');
    }
    const email: Identifier = { kind: 'email', value: identity.email };
    const existing = await this.users.findByIdentifier(email);
    if (existing !== undefined) {
      // The provider vouches for the address, which a password sign-up never did.
      await this.users.markEmailVerified(existing.id, now);
      return existing;
    }
    const name = input.name?.trim() ?? identity.name;
    const user = await this.users.insert({
      identifier: email,
      passwordHash: null,
      name: name === '' ? null : name,
      preferredLanguage: requestLanguage,
      emailVerifiedAt: now,
      phoneVerifiedAt: null,
    });
    await this.events.publish({
      type: 'identity.UserRegistered',
      aggregateType: 'user',
      aggregateId: user.id,
      sequenceNumber: user.version,
      payload: {
        userId: user.id,
        method: provider,
        hasEmail: true,
        hasPhone: false,
        preferredLanguage: user.preferredLanguage,
        platform: client.platform,
        firstTouch: client.firstTouch,
      },
    });
    return user;
  }
}
