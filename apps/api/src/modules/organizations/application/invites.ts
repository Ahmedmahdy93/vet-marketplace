import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { type Invite, INVITE_TTL_DAYS, inviteStatus, MAX_OPEN_INVITES } from '../domain/invite.js';
import type { MemberRole, Membership } from '../domain/organization.js';
import { hashInviteCode, newInviteCode } from './invite-codes.js';
import type { OrganizationView } from './organizations.js';
import type {
  EventPublisher,
  InvitesRepository,
  MembersRepository,
  OrganizationsRepository,
} from './ports.js';

export interface InviteCreated {
  readonly invite: Invite;
  /** Shown once; only its hash is kept. */
  readonly code: string;
}

/**
 * Invitations: an owner makes one and passes the code on; whoever signs in and sends the code
 * joins with the invite's role. Nothing is sent by the platform and no contact data is stored,
 * so an invite works for people who have no account yet.
 */
export class Invites {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly members: MembersRepository,
    private readonly organizations: OrganizationsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** Owners only (the caller checked). 422 `organizations.too_many_invites` past the cap. */
  async create(
    actor: Membership,
    role: MemberRole,
    now: Date = new Date(),
  ): Promise<InviteCreated> {
    const code = newInviteCode();
    const invite = await this.uow.run(async () => {
      if ((await this.invites.countOpen(actor.organizationId, now)) >= MAX_OPEN_INVITES) {
        throw new DomainError('organizations.too_many_invites', { max: MAX_OPEN_INVITES });
      }
      return this.invites.insert({
        organizationId: actor.organizationId,
        role,
        codeHash: hashInviteCode(code),
        createdBy: actor.userId,
        expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
      });
    });
    return { invite, code };
  }

  listOpen(organizationId: string, now: Date = new Date()): Promise<readonly Invite[]> {
    return this.invites.listOpen(organizationId, now);
  }

  /** 404 when the invite is not the organization's or is no longer open. */
  async revoke(organizationId: string, inviteId: string, now: Date = new Date()): Promise<void> {
    if (!(await this.invites.revoke(organizationId, inviteId, now))) {
      throw new DomainError('common.not_found');
    }
  }

  /**
   * The signed-in caller joins. Unknown, used, revoked and expired codes all answer 422
   * `organizations.invite_invalid`; a caller who already belongs answers 409 and the invite
   * stays open for someone else.
   */
  async accept(
    principal: Principal,
    code: string,
    now: Date = new Date(),
  ): Promise<OrganizationView> {
    const found = await this.invites.findByCodeHash(hashInviteCode(code));
    if (found === undefined || inviteStatus(found, now) !== 'open') {
      throw new DomainError('organizations.invite_invalid');
    }
    return this.uow.run(async () => {
      const organization = await this.organizations.touch(found.organizationId, now);
      if ((await this.members.find(organization.id, principal.userId)) !== undefined) {
        throw new DomainError('organizations.already_member');
      }
      const accepted = await this.invites.accept(found.id, principal.userId, now);
      if (accepted === undefined) throw new DomainError('organizations.invite_invalid');
      const membership = await this.members.insert({
        organizationId: organization.id,
        userId: principal.userId,
        role: accepted.role,
      });
      await this.events.publish({
        type: 'organizations.MemberJoined',
        aggregateType: 'organization',
        aggregateId: organization.id,
        sequenceNumber: organization.version,
        payload: {
          organizationId: organization.id,
          userId: principal.userId,
          role: membership.role,
          inviteId: accepted.id,
        },
      });
      return { ...organization, role: membership.role };
    });
  }
}
