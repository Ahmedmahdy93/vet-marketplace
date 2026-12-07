import type { AddressesRepository, MembersRepository, OrganizationsRepository } from './ports.js';

/**
 * What this module forgets when Identity erases a user (architecture doc, "Data protection":
 * erasure "clears consumer addresses"). The user's memberships go. A consumer's organization is
 * the person, so once its last member is gone its addresses are deleted and its name replaced;
 * a clinic, shop or farm is a business and keeps its name and addresses. Safe to rerun.
 */
export class UserErasure {
  constructor(
    private readonly members: MembersRepository,
    private readonly organizations: OrganizationsRepository,
    private readonly addresses: AddressesRepository,
  ) {}

  async forgetUser(
    userId: string,
    now: Date,
  ): Promise<{ memberships: number; consumerOrganizations: number }> {
    const memberships = await this.members.deleteForUser(userId);
    let consumerOrganizations = 0;
    for (const membership of memberships) {
      const organization = await this.organizations.findById(membership.organizationId);
      if (organization?.buyerType !== 'consumer') continue;
      if ((await this.members.count(organization.id)) > 0) continue;
      await this.addresses.deleteAll(organization.id);
      await this.organizations.anonymize(organization.id, now);
      consumerOrganizations += 1;
    }
    return { memberships: memberships.length, consumerOrganizations };
  }
}
