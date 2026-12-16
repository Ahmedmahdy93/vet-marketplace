import { DomainError } from '@vet/contracts';
import type { OrganizationsRepository } from './ports.js';

/**
 * For other modules: whether staff blocked an organization from buying. Checkout and quotes ask
 * before a checkout, a request for quote or an acceptance; the cart lists it as an issue. Reading
 * orders, paying for them and opening claims stay open to a blocked organization.
 */
export class OrganizationStanding {
  constructor(private readonly organizations: OrganizationsRepository) {}

  async isBlocked(organizationId: string): Promise<boolean> {
    const organization = await this.organizations.findById(organizationId);
    return organization?.status === 'blocked';
  }

  /** 403 `organizations.organization_blocked` when staff blocked it. */
  async assertMayOrder(organizationId: string): Promise<void> {
    if (await this.isBlocked(organizationId)) {
      throw new DomainError('organizations.organization_blocked');
    }
  }
}
