import type { Money } from '@vet/money';
import type { DeliveryZone, MemberRole, Seller, SellerStatus } from '../domain/seller.js';
import type { DeliveryZonesRepository, MembersRepository, SellersRepository } from './ports.js';

/** What other modules may know about a seller: what read copies and checks need, never the registration or the address. */
export interface SellerSummary {
  readonly id: string;
  /** The store name buyers see. */
  readonly name: string;
  readonly status: SellerStatus;
  readonly isPlatform: boolean;
  /** The staff-set score that ranks offers after stock and price. */
  readonly score: number;
  /** The governorate the seller ships from. */
  readonly regionCode: string;
  readonly minOrderValue: Money;
  readonly deliveryZones: readonly DeliveryZone[];
}

/**
 * What the documents of a sale copy from the seller (architecture doc, "Order line snapshot":
 * "the order copies ... both tax numbers"; the Consumer Protection Law's invoice names the
 * supplier's legal name, registers and address): Orders freezes them when an order is placed, and
 * the invoice view reads them from the order. Never shown to buyers before a sale.
 */
export interface SellerBillingDetails {
  readonly legalName: string;
  /** Nine digits. */
  readonly taxNumber: string;
  readonly commercialRegisterNumber: string;
  /** The registered address: a governorate code, the city and the street address. */
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  /** YYYY-MM-DD, or null while not VAT-registered. */
  readonly vatRegisteredFrom: string | null;
}

/** A member of a seller's team, for the modules that message or list them: ids and roles only. */
export interface SellerTeamMember {
  readonly userId: string;
  readonly role: MemberRole;
}

/**
 * The interface other modules bind a port to (`useExisting: SellerDirectory`): Offers checks a
 * seller when an offer is created, Orders and Analytics copy the store name, Notifications asks
 * who is on the team. Everything else about a seller comes through the seller events.
 */
export class SellerDirectory {
  constructor(
    private readonly sellers: SellersRepository,
    private readonly zones: DeliveryZonesRepository,
    private readonly members: MembersRepository,
  ) {}

  /** The team's user ids and roles, by when they joined; empty for an unknown seller. */
  async teamOf(sellerId: string): Promise<readonly SellerTeamMember[]> {
    const members = await this.members.list(sellerId);
    return members.map((member) => ({ userId: member.userId, role: member.role }));
  }

  async find(sellerId: string): Promise<SellerSummary | undefined> {
    const seller = await this.sellers.findById(sellerId);
    if (seller === undefined) return undefined;
    return this.summary(seller, await this.zones.list(seller.id));
  }

  async findMany(sellerIds: readonly string[]): Promise<readonly SellerSummary[]> {
    const sellers = await this.sellers.findByIds(sellerIds);
    const zones = await this.zones.listForSellers(sellers.map((seller) => seller.id));
    return sellers.map((seller) => this.summary(seller, zones.get(seller.id) ?? []));
  }

  /** The registration an order and its invoice copy; undefined for an unknown seller. */
  async billingDetails(sellerId: string): Promise<SellerBillingDetails | undefined> {
    const seller = await this.sellers.findById(sellerId);
    if (seller === undefined) return undefined;
    return {
      legalName: seller.legalName,
      taxNumber: seller.taxNumber,
      commercialRegisterNumber: seller.commercialRegisterNumber,
      regionCode: seller.regionCode,
      city: seller.city,
      addressLine: seller.addressLine,
      vatRegisteredFrom: seller.vatRegisteredFrom,
    };
  }

  /** Whether the seller may sell right now: approved and not suspended or closed. */
  async isActive(sellerId: string): Promise<boolean> {
    const seller = await this.sellers.findById(sellerId);
    return seller?.status === 'active';
  }

  private summary(seller: Seller, deliveryZones: readonly DeliveryZone[]): SellerSummary {
    return {
      id: seller.id,
      name: seller.name,
      status: seller.status,
      isPlatform: seller.isPlatform,
      score: seller.score,
      regionCode: seller.regionCode,
      minOrderValue: seller.minOrderValue,
      deliveryZones,
    };
  }
}
