import { DomainError } from '@vet/contracts';
import type { Language } from '@vet/i18n';
import { Money } from '@vet/money';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { diffFlat } from '../../../shared/events/flat-diff.js';
import {
  type DeliveryMode,
  type DeliveryZone,
  describeZones,
  flattenSeller,
  languageOfText,
  type MemberRole,
  normalizeTaxNumber,
  type Seller,
} from '../domain/seller.js';
import type {
  DeliveryZonesRepository,
  MembersRepository,
  RegionCheck,
  SellerChanges,
  SellersRepository,
} from './ports.js';
import type { SellerEvents } from './seller-events.js';

export interface SellerProfileInput {
  readonly name: string;
  readonly legalName: string;
  readonly commercialRegisterNumber: string;
  /** Nine digits, with or without dashes. */
  readonly taxNumber: string;
  /** YYYY-MM-DD, or null while not VAT-registered. */
  readonly vatRegisteredFrom?: string | null | undefined;
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly about?: string | null | undefined;
  /** Pounds with at most two decimals; "0" (the default) means no minimum. */
  readonly minOrderValue?: string | undefined;
}

export interface CreateSellerInput extends SellerProfileInput {
  /** Staff only: the platform's own store. */
  readonly isPlatform?: boolean | undefined;
}

export interface UpdateSellerInput {
  readonly name?: string | undefined;
  readonly legalName?: string | undefined;
  readonly commercialRegisterNumber?: string | undefined;
  readonly taxNumber?: string | undefined;
  readonly vatRegisteredFrom?: string | null | undefined;
  readonly regionCode?: string | undefined;
  readonly city?: string | undefined;
  readonly addressLine?: string | undefined;
  /** Null clears it. */
  readonly about?: string | null | undefined;
  readonly minOrderValue?: string | undefined;
  /** The version the client read. */
  readonly version: number;
}

export interface DeliveryZoneInput {
  readonly regionCode: string;
  readonly mode: DeliveryMode;
  readonly fee: string;
}

/** A seller with the zones it delivers to. */
export interface SellerState {
  readonly seller: Seller;
  readonly deliveryZones: readonly DeliveryZone[];
}

/** A seller as one of its team sees it. */
export interface MemberSellerState extends SellerState {
  readonly role: MemberRole;
}

/** 422 `sellers.invalid_tax_number` unless nine digits. */
export function taxNumberOf(raw: string): string {
  const taxNumber = normalizeTaxNumber(raw);
  if (taxNumber === undefined) throw new DomainError('sellers.invalid_tax_number');
  return taxNumber;
}

/** 422 `sellers.invalid_amount` for a negative amount or one with more than two decimals. */
export function amountOf(raw: string, field: string): Money {
  let amount: Money;
  try {
    amount = Money.of(raw);
  } catch {
    throw new DomainError('sellers.invalid_amount', { field });
  }
  if (amount.isNegative() || !amount.round(2).eq(amount)) {
    throw new DomainError('sellers.invalid_amount', { field });
  }
  return amount;
}

function aboutOf(
  raw: string | null | undefined,
): { readonly text: string; readonly language: Language } | null | undefined {
  if (raw === undefined) return undefined;
  const text = raw?.trim() ?? '';
  return text === '' ? null : { text, language: languageOfText(text) };
}

/**
 * Sellers (architecture doc, "Modules and boundaries": seller profiles, location, delivery
 * regions and fees). A person applies and becomes the owner of a pending seller; staff create a
 * seller for a business they signed, and the platform's own store. Owners keep the profile and
 * the delivery zones; every change publishes `sellers.SellerUpdated` with the whole state.
 */
export class Sellers {
  constructor(
    private readonly sellers: SellersRepository,
    private readonly zones: DeliveryZonesRepository,
    private readonly members: MembersRepository,
    private readonly regions: RegionCheck,
    private readonly uow: UnitOfWork,
    private readonly events: SellerEvents,
  ) {}

  /**
   * `owner` becomes the first owner; staff pass null and invite the team later. 409
   * `sellers.platform_seller_exists` for a second platform store.
   */
  async create(input: CreateSellerInput, owner: Principal | null): Promise<SellerState> {
    await this.requireRegion(input.regionCode);
    const about = aboutOf(input.about) ?? null;
    return this.uow.run(async () => {
      if (input.isPlatform === true && (await this.sellers.findPlatform()) !== undefined) {
        throw new DomainError('sellers.platform_seller_exists');
      }
      const seller = await this.sellers.insert({
        name: input.name.trim(),
        legalName: input.legalName.trim(),
        commercialRegisterNumber: input.commercialRegisterNumber.trim(),
        taxNumber: taxNumberOf(input.taxNumber),
        vatRegisteredFrom: input.vatRegisteredFrom ?? null,
        regionCode: input.regionCode,
        city: input.city.trim(),
        addressLine: input.addressLine.trim(),
        about: about?.text ?? null,
        aboutLanguage: about?.language ?? null,
        minOrderValue: amountOf(input.minOrderValue ?? '0', 'minOrderValue'),
        isPlatform: input.isPlatform ?? false,
      });
      if (owner !== null) {
        await this.members.insert({ sellerId: seller.id, userId: owner.userId, role: 'owner' });
      }
      await this.events.state('sellers.SellerUpdated', seller, []);
      const flat = flattenSeller(seller);
      await this.events.audit(seller, 'seller.created', {
        changedFields: Object.keys(flat),
        before: null,
        after: flat,
      });
      return { seller, deliveryZones: [] };
    });
  }

  /** 404 `common.not_found` for an unknown seller. */
  async get(sellerId: string): Promise<Seller> {
    const seller = await this.sellers.findById(sellerId);
    if (seller === undefined) throw new DomainError('common.not_found');
    return seller;
  }

  async state(sellerId: string): Promise<SellerState> {
    const seller = await this.get(sellerId);
    return { seller, deliveryZones: await this.zones.list(seller.id) };
  }

  /** The sellers the caller is on the team of. */
  async listMine(principal: Principal): Promise<readonly MemberSellerState[]> {
    const memberships = await this.members.listForUser(principal.userId);
    if (memberships.length === 0) return [];
    const ids = memberships.map((membership) => membership.sellerId);
    const sellers = await this.sellers.findByIds(ids);
    const zones = await this.zones.listForSellers(ids);
    return memberships.flatMap((membership) => {
      const seller = sellers.find((found) => found.id === membership.sellerId);
      if (seller === undefined) return [];
      return [{ seller, deliveryZones: zones.get(seller.id) ?? [], role: membership.role }];
    });
  }

  /** 409 `common.version_conflict` when the seller changed since the client read it; 409 `sellers.seller_closed` once closed. */
  async update(
    sellerId: string,
    input: UpdateSellerInput,
    now: Date = new Date(),
  ): Promise<SellerState> {
    if (input.regionCode !== undefined) await this.requireRegion(input.regionCode);
    const changes: SellerChanges = {
      name: input.name?.trim(),
      legalName: input.legalName?.trim(),
      commercialRegisterNumber: input.commercialRegisterNumber?.trim(),
      taxNumber: input.taxNumber === undefined ? undefined : taxNumberOf(input.taxNumber),
      vatRegisteredFrom: input.vatRegisteredFrom,
      regionCode: input.regionCode,
      city: input.city?.trim(),
      addressLine: input.addressLine?.trim(),
      about: aboutOf(input.about),
      minOrderValue:
        input.minOrderValue === undefined
          ? undefined
          : amountOf(input.minOrderValue, 'minOrderValue'),
    };
    return this.uow.run(async () => {
      const current = await this.get(sellerId);
      if (current.status === 'closed') throw new DomainError('sellers.seller_closed');
      const updated = await this.sellers.update(current.id, changes, input.version, now);
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const deliveryZones = await this.events.state('sellers.SellerUpdated', updated);
      await this.events.audit(
        updated,
        'seller.updated',
        diffFlat(flattenSeller(current), flattenSeller(updated)),
      );
      return { seller: updated, deliveryZones };
    });
  }

  /**
   * The whole list of governorates the seller delivers to, at once. 422
   * `sellers.duplicate_delivery_zone` for a governorate listed twice, `sellers.unknown_region`
   * for a code Platform does not know, `sellers.invalid_amount` for a bad fee.
   */
  async replaceDeliveryZones(
    sellerId: string,
    inputs: readonly DeliveryZoneInput[],
    version: number,
    now: Date = new Date(),
  ): Promise<SellerState> {
    const zones: DeliveryZone[] = [];
    for (const input of inputs) {
      if (zones.some((zone) => zone.regionCode === input.regionCode)) {
        throw new DomainError('sellers.duplicate_delivery_zone', { regionCode: input.regionCode });
      }
      await this.requireRegion(input.regionCode);
      zones.push({
        regionCode: input.regionCode,
        mode: input.mode,
        fee: amountOf(input.fee, 'fee'),
      });
    }
    zones.sort((a, b) => (a.regionCode < b.regionCode ? -1 : a.regionCode > b.regionCode ? 1 : 0));
    return this.uow.run(async () => {
      const current = await this.get(sellerId);
      if (current.status === 'closed') throw new DomainError('sellers.seller_closed');
      const updated = await this.sellers.update(current.id, {}, version, now);
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const before = await this.zones.list(current.id);
      await this.zones.replace(current.id, zones);
      await this.events.state('sellers.SellerUpdated', updated, zones);
      await this.events.audit(updated, 'seller.delivery_zones_replaced', {
        changedFields: ['deliveryZones'],
        before: { deliveryZones: describeZones(before) },
        after: { deliveryZones: describeZones(zones) },
      });
      return { seller: updated, deliveryZones: zones };
    });
  }

  /** 422 `sellers.unknown_region` unless Platform knows the governorate and it is active. */
  private async requireRegion(code: string): Promise<void> {
    if (!(await this.regions.isActive(code))) throw new DomainError('sellers.unknown_region');
  }
}
