import type { BuyerType, MemberRole } from '../domain/organization.js';
import type { AddressesRepository, MembersRepository, OrganizationsRepository } from './ports.js';

/** What other modules may know about an organization: the name and tax number on its orders and messages, and its kind. */
export interface OrganizationSummary {
  readonly id: string;
  readonly name: string;
  readonly buyerType: BuyerType;
  /** Nine digits, or null; Orders copies it onto the order for the invoice. */
  readonly taxNumber: string | null;
}

/** An address as an order copies it (architecture doc, "Core tables": "Orders copy the address"). */
export interface OrganizationAddress {
  readonly id: string;
  /** A governorate code from Platform, such as EG-C. */
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly contactName: string;
  /** E.164. */
  readonly phone: string;
  readonly isDefault: boolean;
}

/** A member, for the modules that message or list them: ids and roles only. */
export interface OrganizationMember {
  readonly userId: string;
  readonly role: MemberRole;
}

/**
 * The interface other modules bind a port to (`useExisting: OrganizationDirectory`):
 * Notifications asks who owns an organization when staff decide its verification; Orders copies
 * the name, the tax number and the address a checkout ships to. People's contact details stay in
 * Identity.
 */
export class OrganizationDirectory {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly members: MembersRepository,
    private readonly addresses: AddressesRepository,
  ) {}

  async find(organizationId: string): Promise<OrganizationSummary | undefined> {
    const organization = await this.organizations.findById(organizationId);
    if (organization === undefined) return undefined;
    return {
      id: organization.id,
      name: organization.name,
      buyerType: organization.buyerType,
      taxNumber: organization.taxNumber,
    };
  }

  /** One of the organization's addresses; undefined when it is not theirs. */
  async address(
    organizationId: string,
    addressId: string,
  ): Promise<OrganizationAddress | undefined> {
    const addresses = await this.addressesOf(organizationId);
    return addresses.find((candidate) => candidate.id === addressId);
  }

  /** The organization's addresses, as its address list orders them; empty for an unknown organization. */
  async addressesOf(organizationId: string): Promise<readonly OrganizationAddress[]> {
    const addresses = await this.addresses.list(organizationId);
    return addresses.map((address) => ({
      id: address.id,
      regionCode: address.regionCode,
      city: address.city,
      addressLine: address.addressLine,
      contactName: address.contactName,
      phone: address.phone,
      isDefault: address.isDefault,
    }));
  }

  /** The members' user ids and roles, by when they joined; empty for an unknown organization. */
  async membersOf(organizationId: string): Promise<readonly OrganizationMember[]> {
    const members = await this.members.list(organizationId);
    return members.map((member) => ({ userId: member.userId, role: member.role }));
  }
}
