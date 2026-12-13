import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { MemberRole, SellerMembership } from '../domain/seller.js';
import type { MembersRepository } from './ports.js';

/**
 * The ownership check of this module (see "Who is calling" in the modules README): a seller the
 * caller is not on the team of answers 404, as if it did not exist; one they belong to without
 * the needed role answers 403. Other modules with seller-side routes (Offers, Orders) bind a port
 * to this class through the module's public interface.
 */
export class SellerAccess {
  constructor(private readonly members: MembersRepository) {}

  async require(
    principal: Principal,
    sellerId: string,
    role?: Extract<MemberRole, 'owner'>,
  ): Promise<SellerMembership> {
    const membership = await this.members.find(sellerId, principal.userId);
    if (membership === undefined) throw new DomainError('common.not_found');
    if (role === 'owner' && membership.role !== 'owner') {
      throw new DomainError('common.forbidden');
    }
    return membership;
  }
}
