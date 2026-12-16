import { createHash } from 'node:crypto';
import type { Language } from '@vet/i18n';
import type { Money } from '@vet/money';
import type { Flat } from '../../../shared/events/flat-diff.js';

/**
 * Sellers (see "Core tables" in the architecture doc): the businesses that sell on the
 * marketplace, and the platform's own store that sells own stock. A seller applies and waits as
 * `pending`; staff approve it, may suspend and reinstate it, and close it for good.
 */
export const SELLER_STATUSES = ['pending', 'active', 'suspended', 'closed'] as const;
export type SellerStatus = (typeof SELLER_STATUSES)[number];

/** How a seller ships to a governorate: with a courier company, or with its own vehicles. */
export const DELIVERY_MODES = ['courier', 'self'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const MEMBER_ROLES = ['owner', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Who moved a seller's status: staff, or Commission and Settlements when a seller stops paying. */
export const STATUS_CHANGE_SOURCES = ['staff', 'settlement'] as const;
export type StatusChangeSource = (typeof STATUS_CHANGE_SOURCES)[number];

/** The only ways a seller's status changes. */
export const SELLER_COMMANDS = ['approve', 'suspend', 'reinstate', 'close'] as const;
export type SellerCommand = (typeof SELLER_COMMANDS)[number];

export interface StatusTransition {
  readonly from: readonly SellerStatus[];
  readonly to: SellerStatus;
  /** The event the command publishes. */
  readonly event: string;
  /** The audit log's action. */
  readonly action: string;
}

export const TRANSITIONS: Readonly<Record<SellerCommand, StatusTransition>> = {
  approve: {
    from: ['pending'],
    to: 'active',
    event: 'sellers.SellerApproved',
    action: 'seller.approved',
  },
  suspend: {
    from: ['active'],
    to: 'suspended',
    event: 'sellers.SellerSuspended',
    action: 'seller.suspended',
  },
  reinstate: {
    from: ['suspended'],
    to: 'active',
    event: 'sellers.SellerReinstated',
    action: 'seller.reinstated',
  },
  close: {
    from: ['pending', 'active', 'suspended'],
    to: 'closed',
    event: 'sellers.SellerClosed',
    action: 'seller.closed',
  },
};

/** Where a command takes a seller from its current status; undefined when it does not apply. */
export function nextStatus(status: SellerStatus, command: SellerCommand): SellerStatus | undefined {
  const transition = TRANSITIONS[command];
  return transition.from.includes(status) ? transition.to : undefined;
}

/** The staff-set rating that ranks a seller's offers after stock and price (plan: "a staff-set seller score"). */
export const SCORE_MIN = 0;
export const SCORE_MAX = 100;
/** Where a new seller starts: neither favoured nor penalised until staff rate it. */
export const DEFAULT_SCORE = 50;

export function isSellerStatus(value: string): value is SellerStatus {
  return (SELLER_STATUSES as readonly string[]).includes(value);
}

export function isDeliveryMode(value: string): value is DeliveryMode {
  return (DELIVERY_MODES as readonly string[]).includes(value);
}

export function isMemberRole(value: string): value is MemberRole {
  return (MEMBER_ROLES as readonly string[]).includes(value);
}

export function isStatusChangeSource(value: string): value is StatusChangeSource {
  return (STATUS_CHANGE_SOURCES as readonly string[]).includes(value);
}

export interface Seller {
  readonly id: string;
  /** The store name buyers see. */
  readonly name: string;
  /** The registered business name, for the agreement and the invoices. */
  readonly legalName: string;
  readonly commercialRegisterNumber: string;
  /** Nine digits. */
  readonly taxNumber: string;
  /** The date VAT registration took effect (YYYY-MM-DD), or null while not VAT-registered. */
  readonly vatRegisteredFrom: string | null;
  /** The governorate the seller ships from, a code from Platform such as EG-C. */
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  /** Text the seller wrote about itself, shown as written. */
  readonly about: string | null;
  /** The language of `about`, from its script. */
  readonly aboutLanguage: Language | null;
  /** The smallest order the seller accepts, in pounds; zero means no minimum. */
  readonly minOrderValue: Money;
  readonly score: number;
  readonly status: SellerStatus;
  /** The platform's own store: at most one. */
  readonly isPlatform: boolean;
  /** The optimistic lock: a write names the version it read. */
  readonly version: number;
  readonly createdAt: Date;
}

export interface DeliveryZone {
  /** A governorate code from Platform. */
  readonly regionCode: string;
  readonly mode: DeliveryMode;
  /** What the buyer pays for delivery there; zero for free delivery. */
  readonly fee: Money;
}

export interface SellerMembership {
  readonly sellerId: string;
  readonly userId: string;
  readonly role: MemberRole;
  readonly joinedAt: Date;
}

/** One step of a seller's status; the rows are append-only. */
export interface StatusChange {
  readonly id: string;
  readonly sellerId: string;
  readonly fromStatus: SellerStatus;
  readonly toStatus: SellerStatus;
  readonly source: StatusChangeSource;
  /** The staff member who decided; null when a settlement rule did. */
  readonly changedBy: string | null;
  /** Why, in words the seller reads. Always present for a suspension. */
  readonly reason: string | null;
  readonly createdAt: Date;
}

/** Egyptian tax registration numbers are nine digits, often written 123-456-789. */
export function normalizeTaxNumber(raw: string): string | undefined {
  const digits = raw.replace(/[\s-]/g, '');
  return /^[0-9]{9}$/.test(digits) ? digits : undefined;
}

/**
 * The language of text a person wrote, from its script (architecture doc, "Multilingual data":
 * detected from the script when saved). Arabic letters make it Arabic; otherwise English, the
 * only other active language. Text without letters counts as Arabic, the default language.
 */
export function languageOfText(text: string): Language {
  const arabic = (text.match(/\p{Script=Arabic}/gu) ?? []).length;
  const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
  return arabic >= latin ? 'ar' : 'en';
}

/**
 * A value the audit log must not quote, reduced to a fingerprint: staff see that the field
 * changed and can tell two values apart, but the registration numbers and the address stay in
 * the sellers table.
 */
function fingerprint(value: string | null): string | null {
  return value === null ? null : createHash('sha256').update(value).digest('hex').slice(0, 12);
}

/** A seller as the audit log records it: the store name and the trading rules in clear, the registration details as fingerprints. */
export function flattenSeller(seller: Seller): Flat {
  return {
    name: seller.name,
    legalName: fingerprint(seller.legalName),
    commercialRegisterNumber: fingerprint(seller.commercialRegisterNumber),
    taxNumber: fingerprint(seller.taxNumber),
    vatRegisteredFrom: seller.vatRegisteredFrom,
    regionCode: seller.regionCode,
    city: seller.city,
    addressLine: fingerprint(seller.addressLine),
    about: fingerprint(seller.about),
    minOrderValue: seller.minOrderValue.toJSON(),
    score: seller.score,
    status: seller.status,
    isPlatform: seller.isPlatform ? 1 : 0,
  };
}

/** The delivery zones as one audit value, so a replaced list shows as one changed field. */
export function describeZones(zones: readonly DeliveryZone[]): string | null {
  if (zones.length === 0) return null;
  return zones
    .map((zone) => `${zone.regionCode} ${zone.mode} ${zone.fee.toJSON()}`)
    .sort()
    .join(', ');
}

/**
 * What every seller event carries (architecture doc, "Best offer": Offers keeps read copies of
 * each seller's status and delivery regions). The whole state goes each time, so a copy can be
 * rebuilt from the latest event alone. The store name is the one name read copies need; the
 * legal name, registration numbers and address never leave the module.
 */
export function sellerEventPayload(
  seller: Seller,
  zones: readonly DeliveryZone[],
): Record<string, unknown> {
  return {
    sellerId: seller.id,
    name: seller.name,
    status: seller.status,
    isPlatform: seller.isPlatform,
    score: seller.score,
    regionCode: seller.regionCode,
    minOrderValue: seller.minOrderValue.toJSON(),
    deliveryZones: zones.map((zone) => ({
      regionCode: zone.regionCode,
      mode: zone.mode,
      fee: zone.fee.toJSON(),
    })),
  };
}
