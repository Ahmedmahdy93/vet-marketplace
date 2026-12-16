import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { MemberRole, SellerMembership } from '../domain/seller.js';
import type { MemberDirectory, MembersRepository, SellersRepository } from './ports.js';
import type { SellerEvents } from './seller-events.js';

/** A team member as the team sees them. */
export interface MemberView extends SellerMembership {
  /** The display name from Identity; null when the person set none. */
  readonly name: string | null;
  readonly isYou: boolean;
}

/**
 * A seller's team. Owners manage roles and remove members; anyone may leave; the last owner
 * stays until another owner exists. Each change bumps the seller's version, which numbers the
 * team events and the audit entries staff read.
 */
export class Members {
  constructor(
    private readonly members: MembersRepository,
    private readonly sellers: SellersRepository,
    private readonly directory: MemberDirectory,
    private readonly uow: UnitOfWork,
    private readonly events: SellerEvents,
  ) {}

  async list(principal: Principal, sellerId: string): Promise<readonly MemberView[]> {
    const memberships = await this.members.list(sellerId);
    const names = await this.directory.namesOf(memberships.map((member) => member.userId));
    return memberships.map((membership) => this.view(principal, membership, names));
  }

  /** Owners only (the caller checked). */
  async changeRole(
    principal: Principal,
    actor: SellerMembership,
    userId: string,
    role: MemberRole,
    now: Date = new Date(),
  ): Promise<MemberView> {
    const changed = await this.uow.run(async () => {
      // Locks the seller row first, so two owners cannot demote each other at once.
      const seller = await this.sellers.touch(actor.sellerId, now);
      const current = await this.members.find(seller.id, userId);
      if (current === undefined) throw new DomainError('common.not_found');
      if (current.role === role) return current;
      await this.keepAnOwner(current);
      const updated = await this.members.updateRole(seller.id, userId, role);
      if (updated === undefined) throw new DomainError('common.not_found');
      await this.events.team('sellers.MemberRoleChanged', seller, { userId, role });
      await this.events.audit(seller, 'seller.member_role_changed', {
        changedFields: ['members'],
        before: { userId, role: current.role },
        after: { userId, role },
      });
      return updated;
    });
    const names = await this.directory.namesOf([changed.userId]);
    return this.view(principal, changed, names);
  }

  /** An owner removes anyone; a member may remove only themselves. */
  async remove(actor: SellerMembership, userId: string, now: Date = new Date()): Promise<void> {
    if (actor.role !== 'owner' && actor.userId !== userId) {
      throw new DomainError('common.forbidden');
    }
    await this.uow.run(async () => {
      const seller = await this.sellers.touch(actor.sellerId, now);
      const current = await this.members.find(seller.id, userId);
      if (current === undefined) throw new DomainError('common.not_found');
      await this.keepAnOwner(current);
      await this.members.delete(seller.id, userId);
      await this.events.team('sellers.MemberRemoved', seller, { userId });
      await this.events.audit(seller, 'seller.member_removed', {
        changedFields: ['members'],
        before: { userId, role: current.role },
        after: null,
      });
    });
  }

  /** 422 `sellers.last_owner` when the member is the only owner. */
  private async keepAnOwner(member: SellerMembership): Promise<void> {
    if (member.role !== 'owner') return;
    if ((await this.members.countOwners(member.sellerId)) <= 1) {
      throw new DomainError('sellers.last_owner');
    }
  }

  private view(
    principal: Principal,
    membership: SellerMembership,
    names: ReadonlyMap<string, string | null>,
  ): MemberView {
    return {
      ...membership,
      name: names.get(membership.userId) ?? null,
      isYou: membership.userId === principal.userId,
    };
  }
}
