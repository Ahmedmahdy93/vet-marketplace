import type { z } from 'zod';
import type { MemberView } from '../application/members.js';
import type { SellerState } from '../application/sellers.js';
import type { Invite } from '../domain/invite.js';
import type { DeliveryZone, MemberRole, StatusChange } from '../domain/seller.js';
import type {
  DeliveryZoneResponse,
  SellerInviteResponse,
  SellerMemberResponse,
  SellerResponse,
  SellerStatusChangeResponse,
} from './schemas.js';

export function zoneBody(zone: DeliveryZone): z.infer<typeof DeliveryZoneResponse> {
  return { regionCode: zone.regionCode, mode: zone.mode, fee: zone.fee.toJSON() };
}

/** A seller with its zones, as the team (`role`) or staff (`role` null) see it. */
export function sellerBody(
  state: SellerState,
  role: MemberRole | null,
): z.infer<typeof SellerResponse> {
  const { seller } = state;
  return {
    id: seller.id,
    name: seller.name,
    legalName: seller.legalName,
    commercialRegisterNumber: seller.commercialRegisterNumber,
    taxNumber: seller.taxNumber,
    vatRegisteredFrom: seller.vatRegisteredFrom,
    regionCode: seller.regionCode,
    city: seller.city,
    addressLine: seller.addressLine,
    about: seller.about,
    aboutLanguage: seller.aboutLanguage,
    minOrderValue: seller.minOrderValue.toJSON(),
    score: seller.score,
    status: seller.status,
    isPlatform: seller.isPlatform,
    deliveryZones: state.deliveryZones.map(zoneBody),
    role,
    version: seller.version,
    createdAt: seller.createdAt.toISOString(),
  };
}

export function statusChangeBody(change: StatusChange): z.infer<typeof SellerStatusChangeResponse> {
  return {
    fromStatus: change.fromStatus,
    toStatus: change.toStatus,
    source: change.source,
    reason: change.reason,
    at: change.createdAt.toISOString(),
  };
}

export function memberBody(member: MemberView): z.infer<typeof SellerMemberResponse> {
  return {
    userId: member.userId,
    name: member.name,
    role: member.role,
    joinedAt: member.joinedAt.toISOString(),
    isYou: member.isYou,
  };
}

export function inviteBody(invite: Invite): z.infer<typeof SellerInviteResponse> {
  return {
    id: invite.id,
    role: invite.role,
    createdAt: invite.createdAt.toISOString(),
    expiresAt: invite.expiresAt.toISOString(),
  };
}
