import type { Language } from '@vet/i18n';
import type { UsersRepository } from './ports.js';

/** How to reach a person, and in which language. */
export interface UserContact {
  readonly userId: string;
  readonly email: string | null;
  /** E.164. */
  readonly phone: string | null;
  readonly language: Language;
  readonly name: string | null;
}

/**
 * Contact details for the Notifications module alone (architecture doc, "Modules and
 * boundaries": Notifications looks up contact details through Identity's interface; events never
 * carry them). Every other module uses `UserDirectory`, which gives names only.
 */
export class ContactDirectory {
  constructor(private readonly users: UsersRepository) {}

  /** The contact per user id. Erased and unknown ids are left out. */
  async contactsOf(userIds: readonly string[]): Promise<ReadonlyMap<string, UserContact>> {
    const users = await this.users.findByIds(userIds);
    return new Map(
      users.map((user) => [
        user.id,
        {
          userId: user.id,
          email: user.email,
          phone: user.phone,
          language: user.preferredLanguage,
          name: user.name,
        },
      ]),
    );
  }
}
