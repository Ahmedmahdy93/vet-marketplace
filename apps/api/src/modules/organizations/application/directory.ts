import type { BuyerType, MemberRole } from '../domain/organization.js';
import type { MembersRepository, OrganizationsRepository } from './ports.js';

/** What other modules may know about an organization: the name on its orders and messages, and its kind. */
export interface OrganizationSummary {
  readonly id: string;
  readonly name: string;
  readonly buyerType: BuyerType;
}

/** A member, for the modules that message or list them: ids and roles only. */
export interface OrganizationMember {
  readonly userId: string;
  readonly role: MemberRole;
}

/**
 * The interface other modules bind a port to (`useExisting: OrganizationDirectory`):
 * Notifications asks who owns an organization when staff decide its verification; Orders will
 * copy the name. Contact details stay in Identity.
 */
export class OrganizationDirectory {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly members: MembersRepository,
  ) {}

  async find(organizationId: string): Promise<OrganizationSummary | undefined> {
    const organization = await this.organizations.findById(organizationId);
    if (organization === undefined) return undefined;
    return { id: organization.id, name: organization.name, buyerType: organization.buyerType };
  }

  /** The members' user ids and roles, by when they joined; empty for an unknown organization. */
  async membersOf(organizationId: string): Promise<readonly OrganizationMember[]> {
    const members = await this.members.list(organizationId);
    return members.map((member) => ({ userId: member.userId, role: member.role }));
  }
}
