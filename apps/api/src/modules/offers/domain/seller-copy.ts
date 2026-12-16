import { MoneyAmount } from '@vet/contracts';
import { Money } from '@vet/money';
import { z } from 'zod';

/** The seller statuses as Sellers publishes them; only `active` sells. */
export const SELLER_COPY_STATUSES = ['pending', 'active', 'suspended', 'closed'] as const;
export type SellerCopyStatus = (typeof SELLER_COPY_STATUSES)[number];

export const ZONE_MODES = ['courier', 'self'] as const;
export type ZoneMode = (typeof ZONE_MODES)[number];

export function isSellerCopyStatus(value: string): value is SellerCopyStatus {
  return (SELLER_COPY_STATUSES as readonly string[]).includes(value);
}

export function isZoneMode(value: string): value is ZoneMode {
  return (ZONE_MODES as readonly string[]).includes(value);
}

/** A governorate the seller delivers to, with how and for how much. */
export interface SellerZone {
  readonly regionCode: string;
  readonly mode: ZoneMode;
  readonly fee: Money;
}

/**
 * What this module keeps of a seller (architecture doc, "Best offer"): the read copy that
 * `canSell()` and the ranking need, updated from the seller events by the sequence rule.
 */
export interface SellerCopy {
  readonly sellerId: string;
  /** The store name buyers see. */
  readonly name: string;
  readonly status: SellerCopyStatus;
  /** The staff-set rating that ranks offers after stock and price. */
  readonly score: number;
  readonly isPlatform: boolean;
  /** The governorate the seller ships from. */
  readonly regionCode: string;
  readonly minOrderValue: Money;
  readonly zones: readonly SellerZone[];
  /** The sequence number of the seller event the copy holds; only a higher one replaces it. */
  readonly sequenceNumber: number;
}

const REGION_CODE = /^EG-[A-Z]{1,3}$/;

/** The payload every `sellers.Seller*` event carries (see sellerEventPayload in the Sellers module). Unknown fields are ignored, so Sellers may add some. */
const SellerEventPayload = z.object({
  sellerId: z.uuid(),
  name: z.string().min(1),
  status: z.enum(SELLER_COPY_STATUSES),
  isPlatform: z.boolean(),
  score: z.number().int().min(0).max(100),
  regionCode: z.string().regex(REGION_CODE),
  minOrderValue: MoneyAmount,
  deliveryZones: z.array(
    z.object({
      regionCode: z.string().regex(REGION_CODE),
      mode: z.enum(ZONE_MODES),
      fee: MoneyAmount,
    }),
  ),
});

/** Reads a seller event's payload into a copy; undefined when the payload is not one this module can apply. */
export function sellerCopyFromEvent(
  payload: unknown,
  sequenceNumber: number,
): SellerCopy | undefined {
  const parsed = SellerEventPayload.safeParse(payload);
  if (!parsed.success || !Number.isInteger(sequenceNumber) || sequenceNumber < 1) return undefined;
  const data = parsed.data;
  return {
    sellerId: data.sellerId,
    name: data.name,
    status: data.status,
    score: data.score,
    isPlatform: data.isPlatform,
    regionCode: data.regionCode,
    minOrderValue: Money.of(data.minOrderValue),
    zones: [...data.deliveryZones]
      .sort((a, b) => (a.regionCode < b.regionCode ? -1 : a.regionCode > b.regionCode ? 1 : 0))
      .map((zone) => ({ regionCode: zone.regionCode, mode: zone.mode, fee: Money.of(zone.fee) })),
    sequenceNumber,
  };
}

/**
 * Whether replacing `before` with `after` changes anything an offer event carries: the store
 * name, the status, the score, the minimum order, the platform flag or where the seller delivers.
 * A seller editing its legal details publishes an event too, and that one changes no offer.
 */
export function affectsOffers(before: SellerCopy | undefined, after: SellerCopy): boolean {
  if (before === undefined) return true;
  return (
    before.name !== after.name ||
    before.status !== after.status ||
    before.score !== after.score ||
    before.isPlatform !== after.isPlatform ||
    !before.minOrderValue.eq(after.minOrderValue) ||
    before.zones.length !== after.zones.length ||
    before.zones.some((zone, index) => {
      const other = after.zones[index];
      return (
        other?.regionCode !== zone.regionCode || other.mode !== zone.mode || !other.fee.eq(zone.fee)
      );
    })
  );
}
