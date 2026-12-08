import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { Membership } from '../domain/organization.js';
import type { MembersRepository } from './ports.js';

/**
 * The ownership check of this module (see "Who is calling" in the modules README): an
 * organization the caller does not belong to answers 404, as if it did not exist; one they
 * belong to without the needed role answers 403.
 */
export class OrganizationAccess {
  constructor(private readonly members: MembersRepository) {}

  async require(principal: Principal, organizationId: string, role?: 'owner'): Promise<Membership> {
    const membership = await this.members.find(organizationId, principal.userId);
    if (membership === undefined) throw new DomainError('common.not_found');
    if (role === 'owner' && membership.role !== 'owner') {
      throw new DomainError('common.forbidden');
    }
    return membership;
  }
}
