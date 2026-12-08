import type { UsersRepository } from './ports.js';

/**
 * What other modules may learn about a user: the display name, for member lists and the like.
 * Modules look people up through Identity's interface instead of reading its tables
 * (architecture doc, "Modules and boundaries"). Never contact data: that is for Notifications.
 */
export class UserDirectory {
  constructor(private readonly users: UsersRepository) {}

  /** The display name per user id; null for a user without one. Erased and unknown ids are left out. */
  async namesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    const users = await this.users.findByIds(userIds);
    return new Map(users.map((user) => [user.id, user.name]));
  }
}
