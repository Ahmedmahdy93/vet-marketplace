import type { OfferCheck, SellerCopy } from '../../offers/index.js';
import type { CartItem, Delivery, LineFacts, SellerFacts } from '../domain/cart.js';
import type {
  AddressBook,
  CartAddress,
  CartProductRecord,
  OfferSource,
  ProductSource,
  StandingCheck,
  SwitchCheck,
  VerificationCheck,
} from './ports.js';

export interface CartPrices {
  /** By cart line id. */
  readonly lines: ReadonlyMap<string, LineFacts>;
  /** By seller id. */
  readonly sellers: ReadonlyMap<string, SellerFacts>;
  /** By product id: every product the lines' offers point at now. */
  readonly products: ReadonlyMap<string, CartProductRecord>;
}

export function isOnSale(product: CartProductRecord | undefined): boolean {
  return product?.status === 'published' && product.deletedAt === null;
}

/**
 * What a cart's lines cost and what stops them, right now: Offers' re-check of every line for
 * the delivery governorate (price after tiers, `canSell()`, delivery, minimum, stock) and
 * Catalog's word on each product. Shared by the cart's reads and by checkout, so both apply the
 * same rules.
 */
export class CartPricing {
  constructor(
    private readonly offers: OfferSource,
    private readonly products: ProductSource,
    private readonly addresses: AddressBook,
    private readonly switches: SwitchCheck,
    private readonly verification: VerificationCheck,
    private readonly standing: StandingCheck,
  ) {}

  async price(items: readonly CartItem[], regionCode: string | null): Promise<CartPrices> {
    const checks = await this.offers.check(
      items.map((item) => ({ offerId: item.offerId, quantity: item.quantity })),
      regionCode,
    );
    const productIds = [
      ...new Set(items.map((item, index) => checks[index]?.offer?.productId ?? item.productId)),
    ];
    const { products } =
      productIds.length === 0
        ? { products: [] }
        : await this.products.list({
            ids: productIds,
            includeDeleted: true,
            limit: productIds.length,
          });
    const productsById = new Map(products.map((product) => [product.id, product]));

    const lines = new Map<string, LineFacts>();
    const sellers = new Map<string, SellerFacts>();
    items.forEach((item, index) => {
      const check = checks[index];
      const productId = check?.offer?.productId ?? item.productId;
      lines.set(item.id, factsOf(check, productId, isOnSale(productsById.get(productId))));
      if (!sellers.has(item.sellerId) && check?.seller !== undefined) {
        sellers.set(item.sellerId, {
          sellerId: item.sellerId,
          name: check.seller.name,
          minOrderValue: check.seller.minOrderValue,
          delivery: deliveryOf(check.seller, regionCode),
        });
      }
    });
    return { lines, sellers, products: productsById };
  }

  /**
   * Where the cart delivers: the address the buyer picked while it is still the organization's,
   * else the organization's default address; undefined when there is neither.
   */
  async deliveryAddress(
    organizationId: string,
    addressId: string | null,
  ): Promise<CartAddress | undefined> {
    const addresses = await this.addresses.addressesOf(organizationId);
    return (
      addresses.find((address) => address.id === addressId) ??
      addresses.find((address) => address.isDefault)
    );
  }

  /**
   * True when buyer verification is switched on and the organization, a business, is not verified
   * yet: consumers are never verified and order without it.
   */
  async verificationRequired(organizationId: string): Promise<boolean> {
    if (!(await this.switches.isEnabled('buyer_verification'))) return false;
    return this.verification.awaitsVerification(organizationId);
  }

  /** True when staff blocked the organization from buying. */
  organizationBlocked(organizationId: string): Promise<boolean> {
    return this.standing.isBlocked(organizationId);
  }

  /** 403 `organizations.organization_blocked` when staff blocked the organization. */
  assertMayOrder(organizationId: string): Promise<void> {
    return this.standing.assertMayOrder(organizationId);
  }
}

function factsOf(
  check: OfferCheck | undefined,
  productId: string,
  productOnSale: boolean,
): LineFacts {
  return {
    productId,
    currentUnitPrice: check?.unitPrice,
    listUnitPrice: check?.offer?.unitPrice,
    tierMinQuantity: check?.tierMinQuantity ?? null,
    minOrderQuantity: check?.offer?.minOrderQuantity ?? null,
    available: check?.available ?? 0,
    unitCost: check?.unitCost ?? null,
    leadTimeDays: check?.offer?.leadTimeDays ?? null,
    productOnSale,
    problems: check?.problems ?? [{ code: 'offers.offer_unavailable' }],
  };
}

function deliveryOf(seller: SellerCopy, regionCode: string | null): Delivery | null {
  const zone =
    regionCode === null
      ? undefined
      : seller.zones.find((candidate) => candidate.regionCode === regionCode);
  return zone === undefined ? null : { mode: zone.mode, fee: zone.fee };
}
