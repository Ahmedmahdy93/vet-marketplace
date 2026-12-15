/**
 * Pure helpers for the seller dashboard (`/seller`): its paths, the application body, what the
 * overview says about a store's status and the steps it still suggests. Nothing here touches
 * Next.js, so the unit tests cover it.
 */
import {
  type DeliveryZone,
  type Seller,
  sellerProfileBody,
  type SellerStatus,
  type SellerStatusChange,
  type SellerValues,
} from '@/lib/sellers/forms';

export const SELLER_AREA_PATH = '/seller';
export const SELLER_APPLY_PATH = '/seller/apply';
export const sellerAreaPath = (sellerId: string, sub = ''): string =>
  `${SELLER_AREA_PATH}/${sellerId}${sub}`;

/** The sections of one store's dashboard, in the order of its tabs. */
export const SELLER_AREA_SECTIONS = {
  overview: '',
  profile: '/profile',
  zones: '/delivery-zones',
  team: '/team',
} as const;
export type SellerAreaSection = keyof typeof SELLER_AREA_SECTIONS;

/** The application: the profile fields alone (only staff mark the platform's own store). */
export const applySellerBody = (values: Partial<SellerValues>) => sellerProfileBody(values);

/**
 * Where `/seller` sends a person: straight to their one store; nowhere (the page shows the
 * choice, or the invitation to apply) when they have none or several.
 */
export function sellerAreaEntry(sellers: readonly { readonly id: string }[]): string | undefined {
  const [only] = sellers;
  return sellers.length === 1 && only !== undefined ? sellerAreaPath(only.id) : undefined;
}

/** The reason staff gave when the store last entered its current status, if they gave one. */
export function latestReason(
  status: SellerStatus,
  changes: readonly SellerStatusChange[],
): string | null {
  for (let at = changes.length - 1; at >= 0; at -= 1) {
    const change = changes[at];
    if (change?.toStatus === status) return change.reason;
  }
  return null;
}

/** Whether the person may change the store: its owners, while it is not closed. */
export const canManage = (seller: Pick<Seller, 'role' | 'status'>): boolean =>
  seller.role === 'owner' && seller.status !== 'closed';

export interface NextStep {
  readonly key: 'zones' | 'team';
  readonly done: boolean;
  readonly href: string;
}

/**
 * What a store still has to set up, in order: the governorates it delivers to (without them no
 * buyer sees its offers) and the people who run it. A closed store has nothing left to do.
 */
export function nextSteps(
  seller: Pick<Seller, 'id' | 'status' | 'deliveryZones'>,
  memberCount: number,
): NextStep[] {
  if (seller.status === 'closed') return [];
  return [
    {
      key: 'zones',
      done: seller.deliveryZones.length > 0,
      href: sellerAreaPath(seller.id, SELLER_AREA_SECTIONS.zones),
    },
    {
      key: 'team',
      done: memberCount > 1,
      href: sellerAreaPath(seller.id, SELLER_AREA_SECTIONS.team),
    },
  ];
}

/** The governorates a store delivers to, named in the page's language and in the regions' order. */
export function zoneNames(
  zones: readonly DeliveryZone[],
  regions: readonly { readonly code: string; readonly name: string }[],
): string[] {
  const served = new Set(zones.map((zone) => zone.regionCode));
  return regions.filter((region) => served.has(region.code)).map((region) => region.name);
}
