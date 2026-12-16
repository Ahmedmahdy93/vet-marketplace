import type { MembersRepository } from './ports.js';

/**
 * What this module forgets when Identity erases a user (architecture doc, "Data protection"):
 * the person's team memberships. A seller is a business and keeps its names, registration and
 * address; if the erased person was its only owner, staff invite a new one. Safe to rerun.
 */
export class UserErasure {
  constructor(private readonly members: MembersRepository) {}

  async forgetUser(userId: string): Promise<{ memberships: number }> {
    const memberships = await this.members.deleteForUser(userId);
    return { memberships: memberships.length };
  }
}
