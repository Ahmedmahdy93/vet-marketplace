import { DomainError, type DomainErrorItem } from '@vet/contracts';
import type { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { OfferCheck } from '../../offers/index.js';
import {
  buildCart,
  type Cart,
  type CartItem,
  type CartSummary,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  type PaymentMethod,
  reorderQuantity,
} from '../domain/cart.js';
import { type CartPricing, isOnSale } from './cart-pricing.js';
import type {
  AddressBook,
  CartAddress,
  CartsRepository,
  OfferSource,
  OrderHistory,
  PaymentOpener,
  ProductImageUrls,
  ProductSource,
} from './ports.js';

/** Whose cart: one person in one organization they belong to (the caller checked the membership). */
export interface CartActor {
  readonly organizationId: string;
  readonly userId: string;
}

/** A product as a cart line shows it. */
export interface CartProduct {
  readonly id: string;
  readonly translations: readonly {
    readonly languageCode: string;
    readonly name: string;
    readonly slug: string;
  }[];
  readonly packQuantity: number | null;
  readonly packUnitCode: string | null;
  /** The main picture, when the product has one. */
  readonly imageUrl: string | null;
}

export interface CartView {
  /** Undefined until the person first puts something in a cart or picks an address. */
  readonly cart: Cart | undefined;
  /** Where the cart delivers: the address picked, else the organization's default. */
  readonly address: CartAddress | undefined;
  readonly summary: CartSummary;
  /** By product id. */
  readonly products: ReadonlyMap<string, CartProduct>;
  /** The methods each seller of the cart takes, by seller id. */
  readonly paymentMethods: ReadonlyMap<string, readonly PaymentMethod[]>;
}

/** A line of a past order that came back into the cart. */
export interface ReorderedLine {
  readonly lineId: string;
  readonly offerId: string;
  readonly productId: string;
  readonly quantity: number;
  /** The offer of the past order, when the line now comes from another one. */
  readonly replacedOfferId: string | null;
}

/** A line of a past order that could not come back, and why. */
export interface SkippedLine {
  readonly offerId: string;
  readonly productId: string;
  readonly code: 'checkout.product_unavailable' | 'checkout.cart_full';
}

export interface ReorderResult {
  readonly added: readonly ReorderedLine[];
  readonly skipped: readonly SkippedLine[];
}

/** A price the buyer saw on a line and agrees to. */
export interface PriceConfirmation {
  readonly lineId: string;
  readonly unitPrice: Money;
}

/**
 * The cart (architecture doc, "Cart and Checkout"): one open cart per person and organization.
 * Adding an offer again raises its line's quantity. Every add or quantity change takes the
 * offer's current price for the new quantity, after tiers, as the price the buyer confirmed; a
 * price that changes afterwards shows as an issue until the buyer confirms it. An add is refused
 * when the offer cannot sell, the product is off the catalog or the quantity is below the offer's
 * minimum; stock and delivery are issues of the cart instead, since they change by the minute
 * and with the address.
 */
export class Carts {
  constructor(
    private readonly carts: CartsRepository,
    private readonly pricing: CartPricing,
    private readonly offers: OfferSource,
    private readonly products: ProductSource,
    private readonly images: ProductImageUrls,
    private readonly addresses: AddressBook,
    private readonly history: OrderHistory,
    private readonly payments: PaymentOpener,
    private readonly uow: UnitOfWork,
  ) {}

  /** The open cart with today's prices and its issues; an empty view when there is none. */
  async view(actor: CartActor): Promise<CartView> {
    const cart = await this.carts.findOpen(actor.organizationId, actor.userId);
    const items = cart === undefined ? [] : await this.carts.items(cart.id);
    const address = await this.pricing.deliveryAddress(
      actor.organizationId,
      cart?.addressId ?? null,
    );
    const [prices, verificationRequired, organizationBlocked] = await Promise.all([
      this.pricing.price(items, address?.regionCode ?? null),
      this.pricing.verificationRequired(actor.organizationId),
      this.pricing.organizationBlocked(actor.organizationId),
    ]);
    const summary = buildCart(items, prices.lines, prices.sellers, {
      hasAddress: address !== undefined,
      verificationRequired,
      organizationBlocked,
    });
    const products = new Map<string, CartProduct>();
    for (const product of prices.products.values()) {
      const main = product.images[0];
      products.set(product.id, {
        id: product.id,
        translations: product.translations,
        packQuantity: product.packQuantity,
        packUnitCode: product.packUnitCode,
        imageUrl: main === undefined ? null : await this.images.url(main.storageKey),
      });
    }
    const paymentMethods = await this.payments.methodsFor(
      summary.groups.map((group) => group.seller.sellerId),
    );
    return { cart, address, summary, products, paymentMethods };
  }

  async addItem(
    actor: CartActor,
    input: { readonly offerId: string; readonly quantity: number },
    now: Date = new Date(),
  ): Promise<void> {
    await this.uow.run(async () => {
      const cart = await this.carts.openForUpdate(actor.organizationId, actor.userId);
      const items = await this.carts.items(cart.id);
      const existing = items.find((item) => item.offerId === input.offerId);
      if (existing === undefined && items.length >= MAX_CART_LINES) {
        throw new DomainError('checkout.cart_full', { max: MAX_CART_LINES });
      }
      const already = existing?.quantity ?? 0;
      const quantity = already + input.quantity;
      if (quantity > MAX_LINE_QUANTITY) {
        throw tooMany('/quantity', MAX_LINE_QUANTITY - already);
      }
      const check = await this.sellable(input.offerId, quantity, '/offerId');
      if (existing === undefined) {
        await this.carts.insertItem({
          cartId: cart.id,
          offerId: check.offer.id,
          productId: check.offer.productId,
          sellerId: check.offer.sellerId,
          quantity,
          unitPrice: check.unitPrice,
        });
      } else {
        await this.carts.updateItem(existing.id, { quantity, unitPrice: check.unitPrice }, now);
      }
      await this.carts.touch(cart.id, now);
    });
  }

  /** A new quantity for a line; 404 for a line that is not in the person's open cart. */
  async setQuantity(
    actor: CartActor,
    lineId: string,
    quantity: number,
    now: Date = new Date(),
  ): Promise<void> {
    await this.uow.run(async () => {
      const { cart, item } = await this.lockedLine(actor, lineId);
      const check = await this.sellable(item.offerId, quantity, undefined);
      await this.carts.updateItem(item.id, { quantity, unitPrice: check.unitPrice }, now);
      await this.carts.touch(cart.id, now);
    });
  }

  async removeItem(actor: CartActor, lineId: string, now: Date = new Date()): Promise<void> {
    await this.uow.run(async () => {
      const { cart, item } = await this.lockedLine(actor, lineId);
      await this.carts.deleteItem(item.id);
      await this.carts.touch(cart.id, now);
    });
  }

  /** The delivery address: one of the organization's (422 `checkout.unknown_address` otherwise). */
  async setAddress(actor: CartActor, addressId: string, now: Date = new Date()): Promise<void> {
    const address = await this.addresses.address(actor.organizationId, addressId);
    if (address === undefined) throw unknownAddress();
    await this.uow.run(async () => {
      const cart = await this.carts.openForUpdate(actor.organizationId, actor.userId);
      await this.carts.setAddress(cart.id, addressId, now);
    });
  }

  /**
   * The buyer agrees to the prices they saw: a line takes the price only while it still is the
   * offer's price for the quantity, so a price that changed again stays an issue. Lines of other
   * carts are ignored.
   */
  async confirmPrices(
    actor: CartActor,
    confirmations: readonly PriceConfirmation[],
    now: Date = new Date(),
  ): Promise<void> {
    await this.uow.run(async () => {
      const cart = await this.carts.lockOpen(actor.organizationId, actor.userId);
      if (cart === undefined) return;
      const items = await this.carts.items(cart.id);
      const confirmed = items.filter((item) =>
        confirmations.some((confirmation) => confirmation.lineId === item.id),
      );
      const checks = await this.offers.check(
        confirmed.map((item) => ({ offerId: item.offerId, quantity: item.quantity })),
        null,
      );
      let changed = false;
      for (const [index, item] of confirmed.entries()) {
        const current = checks[index]?.unitPrice;
        const seen = confirmations.find((confirmation) => confirmation.lineId === item.id);
        if (
          current !== undefined &&
          seen !== undefined &&
          current.eq(seen.unitPrice) &&
          !current.eq(item.unitPrice)
        ) {
          await this.carts.updateItem(
            item.id,
            { quantity: item.quantity, unitPrice: current },
            now,
          );
          changed = true;
        }
      }
      if (changed) await this.carts.touch(cart.id, now);
    });
  }

  /**
   * Quick reorder (spec, "B2B"): every line of a past order of the organization comes back into
   * the cart at today's price, from the same offer while it still sells to the delivery address,
   * else from the best offer on the product now. A quantity below the offer's minimum is raised to
   * it; a line already in the cart grows. Products no offer sells now are skipped and listed.
   */
  async reorder(actor: CartActor, orderId: string, now: Date = new Date()): Promise<ReorderResult> {
    const order = await this.history.forOrganization(actor.organizationId, orderId);
    return this.uow.run(async () => {
      const cart = await this.carts.openForUpdate(actor.organizationId, actor.userId);
      const address = await this.pricing.deliveryAddress(actor.organizationId, cart.addressId);
      const regionCode = address?.regionCode ?? null;
      const items = await this.carts.items(cart.id);

      const originals = await this.offers.check(
        order.lines.map((line) => ({ offerId: line.offerId, quantity: line.quantity })),
        regionCode,
      );
      const replace = order.lines.filter((_line, index) => !sellsHere(originals[index]));
      const best = await this.offers.bestFor(
        [...new Set(replace.map((line) => line.productId))],
        regionCode,
      );

      const choices = order.lines.map((line, index) => {
        const original = originals[index];
        if (original?.offer !== undefined && sellsHere(original)) {
          return { line, offer: original.offer, replacedOfferId: null };
        }
        const offer = best.find((candidate) => candidate.productId === line.productId)?.best?.offer;
        return { line, offer, replacedOfferId: offer === undefined ? null : line.offerId };
      });
      const productIds = [
        ...new Set(
          choices.flatMap((choice) => (choice.offer === undefined ? [] : [choice.offer.productId])),
        ),
      ];
      const { products } =
        productIds.length === 0
          ? { products: [] }
          : await this.products.list({
              ids: productIds,
              includeDeleted: true,
              limit: productIds.length,
            });

      const skipped: SkippedLine[] = [];
      const wanted: {
        offerId: string;
        productId: string;
        sellerId: string;
        quantity: number;
        replacedOfferId: string | null;
        existing: CartItem | undefined;
      }[] = [];
      let lineCount = items.length;
      for (const { line, offer, replacedOfferId } of choices) {
        if (
          offer === undefined ||
          !isOnSale(products.find((product) => product.id === offer.productId))
        ) {
          skipped.push({
            offerId: line.offerId,
            productId: line.productId,
            code: 'checkout.product_unavailable',
          });
          continue;
        }
        const existing = items.find((item) => item.offerId === offer.id);
        if (existing === undefined && lineCount >= MAX_CART_LINES) {
          skipped.push({
            offerId: line.offerId,
            productId: line.productId,
            code: 'checkout.cart_full',
          });
          continue;
        }
        if (existing === undefined) lineCount += 1;
        const quantity = Math.min(
          (existing?.quantity ?? 0) + reorderQuantity(line.quantity, offer.minOrderQuantity),
          MAX_LINE_QUANTITY,
        );
        wanted.push({
          offerId: offer.id,
          productId: offer.productId,
          sellerId: offer.sellerId,
          quantity,
          replacedOfferId,
          existing,
        });
      }

      const prices = await this.offers.check(
        wanted.map((entry) => ({ offerId: entry.offerId, quantity: entry.quantity })),
        null,
      );
      const added: ReorderedLine[] = [];
      for (const [index, entry] of wanted.entries()) {
        const unitPrice = prices[index]?.unitPrice;
        if (unitPrice === undefined)
          throw new Error(`Offer ${entry.offerId} vanished during a reorder`);
        let lineId: string;
        if (entry.existing === undefined) {
          const inserted = await this.carts.insertItem({
            cartId: cart.id,
            offerId: entry.offerId,
            productId: entry.productId,
            sellerId: entry.sellerId,
            quantity: entry.quantity,
            unitPrice,
          });
          lineId = inserted.id;
        } else {
          await this.carts.updateItem(
            entry.existing.id,
            { quantity: entry.quantity, unitPrice },
            now,
          );
          lineId = entry.existing.id;
        }
        added.push({
          lineId,
          offerId: entry.offerId,
          productId: entry.productId,
          quantity: entry.quantity,
          replacedOfferId: entry.replacedOfferId,
        });
      }
      if (added.length > 0) await this.carts.touch(cart.id, now);
      return { added, skipped };
    });
  }

  /** The open cart and one of its lines, both locked; 404 when either is missing. */
  private async lockedLine(
    actor: CartActor,
    lineId: string,
  ): Promise<{ cart: Cart; item: CartItem }> {
    const cart = await this.carts.lockOpen(actor.organizationId, actor.userId);
    const item =
      cart === undefined
        ? undefined
        : (await this.carts.items(cart.id)).find((candidate) => candidate.id === lineId);
    if (cart === undefined || item === undefined) throw new DomainError('common.not_found');
    return { cart, item };
  }

  /**
   * The offer's check for `quantity` when a line may take it: 409 `offers.offer_unavailable` when
   * the offer or its seller cannot sell, 409 `checkout.product_unavailable` when the product is
   * off the catalog, 422 `offers.below_min_quantity` under the offer's minimum.
   */
  private async sellable(
    offerId: string,
    quantity: number,
    offerPointer: string | undefined,
  ): Promise<OfferCheck & { offer: NonNullable<OfferCheck['offer']>; unitPrice: Money }> {
    const [check] = await this.offers.check([{ offerId, quantity }], null);
    const at = offerPointer === undefined ? {} : { pointer: offerPointer };
    if (
      check?.offer === undefined ||
      check.unitPrice === undefined ||
      check.problems.some((problem) => problem.code === 'offers.offer_unavailable')
    ) {
      throw new DomainError('offers.offer_unavailable', {}, [
        { ...at, code: 'offers.offer_unavailable' },
      ]);
    }
    const { products } = await this.products.list({
      ids: [check.offer.productId],
      includeDeleted: true,
      limit: 1,
    });
    if (!isOnSale(products[0])) {
      throw new DomainError('checkout.product_unavailable', {}, [
        { ...at, code: 'checkout.product_unavailable' },
      ]);
    }
    const below = check.problems.find((problem) => problem.code === 'offers.below_min_quantity');
    if (below !== undefined) {
      throw new DomainError('offers.below_min_quantity', below.params, [
        { pointer: '/quantity', code: 'offers.below_min_quantity', params: below.params },
      ]);
    }
    return { ...check, offer: check.offer, unitPrice: check.unitPrice };
  }
}

/** Whether the offer still sells, and delivers to the governorate when one is known. */
function sellsHere(check: OfferCheck | undefined): boolean {
  return (
    check?.offer !== undefined &&
    !check.problems.some(
      (problem) =>
        problem.code === 'offers.offer_unavailable' || problem.code === 'offers.not_delivered_here',
    )
  );
}

export function unknownAddress(): DomainError {
  return new DomainError('checkout.unknown_address', {}, [
    { pointer: '/addressId', code: 'checkout.unknown_address' },
  ]);
}

function tooMany(pointer: string, maximum: number): DomainError {
  const item: DomainErrorItem = { pointer, code: 'validation.too_big', params: { maximum } };
  return new DomainError('common.validation_failed', { count: 1 }, [item]);
}
