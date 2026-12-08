import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { MemberRole, Membership } from '../domain/organization.js';
import type {
  EventPublisher,
  MemberDirectory,
  MembersRepository,
  OrganizationsRepository,
} from './ports.js';

/** A member as the organization's members see them. */
export interface MemberView extends Membership {
  /** The display name from Identity; null when the person set none. */
  readonly name: string | null;
  readonly isYou: boolean;
}

/**
 * The people of an organization. Owners manage roles and remove members; anyone may leave; the
 * last owner stays until another owner exists, so no organization is left without one. Each
 * change bumps the organization's version, which numbers the member events.
 */
export class Members {
  constructor(
    private readonly members: MembersRepository,
    private readonly organizations: OrganizationsRepository,
    private readonly directory: MemberDirectory,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async list(principal: Principal, organizationId: string): Promise<readonly MemberView[]> {
    const memberships = await this.members.list(organizationId);
    const names = await this.directory.namesOf(memberships.map((member) => member.userId));
    return memberships.map((membership) => this.view(principal, membership, names));
  }

  /** Owners only (the caller checked). */
  async changeRole(
    principal: Principal,
    actor: Membership,
    userId: string,
    role: MemberRole,
    now: Date = new Date(),
  ): Promise<MemberView> {
    const changed = await this.uow.run(async () => {
      // Locks the organization row first, so two owners cannot demote each other at once.
      const organization = await this.organizations.touch(actor.organizationId, now);
      const current = await this.members.find(organization.id, userId);
      if (current === undefined) throw new DomainError('common.not_found');
      if (current.role === role) return current;
      await this.keepAnOwner(current);
      const updated = await this.members.updateRole(organization.id, userId, role);
      if (updated === undefined) throw new DomainError('common.not_found');
      await this.events.publish({
        type: 'organizations.MemberRoleChanged',
        aggregateType: 'organization',
        aggregateId: organization.id,
        sequenceNumber: organization.version,
        payload: { organizationId: organization.id, userId, role },
      });
      return updated;
    });
    const names = await this.directory.namesOf([changed.userId]);
    return this.view(principal, changed, names);
  }

  /** An owner removes anyone; a member may remove only themselves. */
  async remove(actor: Membership, userId: string, now: Date = new Date()): Promise<void> {
    if (actor.role !== 'owner' && actor.userId !== userId) {
      throw new DomainError('common.forbidden');
    }
    await this.uow.run(async () => {
      const organization = await this.organizations.touch(actor.organizationId, now);
      const current = await this.members.find(organization.id, userId);
      if (current === undefined) throw new DomainError('common.not_found');
      await this.keepAnOwner(current);
      await this.members.delete(organization.id, userId);
      await this.events.publish({
        type: 'organizations.MemberRemoved',
        aggregateType: 'organization',
        aggregateId: organization.id,
        sequenceNumber: organization.version,
        payload: { organizationId: organization.id, userId },
      });
    });
  }

  /** 422 `organizations.last_owner` when the member is the only owner. */
  private async keepAnOwner(member: Membership): Promise<void> {
    if (member.role !== 'owner') return;
    if ((await this.members.countOwners(member.organizationId)) <= 1) {
      throw new DomainError('organizations.last_owner');
    }
  }

  private view(
    principal: Principal,
    membership: Membership,
    names: ReadonlyMap<string, string | null>,
  ): MemberView {
    return {
      ...membership,
      name: names.get(membership.userId) ?? null,
      isYou: membership.userId === principal.userId,
    };
  }
}
