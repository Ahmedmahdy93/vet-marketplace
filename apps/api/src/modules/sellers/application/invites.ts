import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { type Invite, INVITE_TTL_DAYS, inviteStatus, MAX_OPEN_INVITES } from '../domain/invite.js';
import type { MemberRole } from '../domain/seller.js';
import { hashInviteCode, newInviteCode } from './invite-codes.js';
import type {
  DeliveryZonesRepository,
  InvitesRepository,
  MembersRepository,
  SellersRepository,
} from './ports.js';
import type { SellerEvents } from './seller-events.js';
import type { MemberSellerState } from './sellers.js';

export interface InviteCreated {
  readonly invite: Invite;
  /** Shown once; only its hash is kept. */
  readonly code: string;
}

/**
 * Invitations to a seller's team: an owner, or staff for a seller they created, makes one and
 * passes the code on; whoever signs in and sends it joins with the invite's role. Nothing is sent
 * by the platform and no contact data is stored, so an invite works for people without an account.
 */
export class Invites {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly members: MembersRepository,
    private readonly sellers: SellersRepository,
    private readonly zones: DeliveryZonesRepository,
    private readonly uow: UnitOfWork,
    private readonly events: SellerEvents,
  ) {}

  /** 422 `sellers.too_many_invites` past the cap; 409 `sellers.seller_closed` once closed. */
  async create(
    sellerId: string,
    createdBy: string,
    role: MemberRole,
    now: Date = new Date(),
  ): Promise<InviteCreated> {
    const code = newInviteCode();
    const invite = await this.uow.run(async () => {
      const seller = await this.sellers.findById(sellerId);
      if (seller === undefined) throw new DomainError('common.not_found');
      if (seller.status === 'closed') throw new DomainError('sellers.seller_closed');
      if ((await this.invites.countOpen(sellerId, now)) >= MAX_OPEN_INVITES) {
        throw new DomainError('sellers.too_many_invites', { max: MAX_OPEN_INVITES });
      }
      return this.invites.insert({
        sellerId,
        role,
        codeHash: hashInviteCode(code),
        createdBy,
        expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
      });
    });
    return { invite, code };
  }

  listOpen(sellerId: string, now: Date = new Date()): Promise<readonly Invite[]> {
    return this.invites.listOpen(sellerId, now);
  }

  /** 404 when the invite is not the seller's or is no longer open. */
  async revoke(sellerId: string, inviteId: string, now: Date = new Date()): Promise<void> {
    if (!(await this.invites.revoke(sellerId, inviteId, now))) {
      throw new DomainError('common.not_found');
    }
  }

  /**
   * The signed-in caller joins. Unknown, used, revoked and expired codes all answer 422
   * `sellers.invite_invalid`; a caller who already belongs answers 409 and the invite stays open
   * for someone else.
   */
  async accept(
    principal: Principal,
    code: string,
    now: Date = new Date(),
  ): Promise<MemberSellerState> {
    const found = await this.invites.findByCodeHash(hashInviteCode(code));
    if (found === undefined || inviteStatus(found, now) !== 'open') {
      throw new DomainError('sellers.invite_invalid');
    }
    return this.uow.run(async () => {
      const seller = await this.sellers.touch(found.sellerId, now);
      if (seller.status === 'closed') throw new DomainError('sellers.invite_invalid');
      if ((await this.members.find(seller.id, principal.userId)) !== undefined) {
        throw new DomainError('sellers.already_member');
      }
      const accepted = await this.invites.accept(found.id, principal.userId, now);
      if (accepted === undefined) throw new DomainError('sellers.invite_invalid');
      const membership = await this.members.insert({
        sellerId: seller.id,
        userId: principal.userId,
        role: accepted.role,
      });
      await this.events.team('sellers.MemberJoined', seller, {
        userId: principal.userId,
        role: membership.role,
        inviteId: accepted.id,
      });
      await this.events.audit(seller, 'seller.member_joined', {
        changedFields: ['members'],
        before: null,
        after: { userId: principal.userId, role: membership.role },
      });
      return { seller, deliveryZones: await this.zones.list(seller.id), role: membership.role };
    });
  }
}
