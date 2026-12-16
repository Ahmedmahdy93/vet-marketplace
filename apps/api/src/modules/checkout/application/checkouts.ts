import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import type { PlacedOrder } from '../../orders/index.js';
import {
  buildCart,
  type CartGroup,
  type PaymentChoice,
  type PaymentMethod,
  paymentIssues,
} from '../domain/cart.js';
import type { CartActor } from './carts.js';
import { unknownAddress } from './carts.js';
import type { CartPricing } from './cart-pricing.js';
import type {
  AddressBook,
  CartsRepository,
  EventPublisher,
  OrderPlacer,
  PaymentOpener,
  StockHolds,
} from './ports.js';

export interface CheckoutInput {
  /** One of the organization's addresses; the orders copy it. */
  readonly addressId: string;
  /** One payment method per seller in the cart. */
  readonly payments: readonly PaymentChoice[];
}

export interface CompletedOrder {
  readonly orderId: string;
  readonly number: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly paymentMethod: PaymentMethod;
  readonly paymentId: string;
  /** Where to transfer an InstaPay order; null for cash on delivery. */
  readonly instapayAddress: string | null;
  readonly linesTotal: Money;
  readonly deliveryFee: Money;
  readonly totalDue: Money;
  readonly lineCount: number;
}

export interface CompletedCheckout {
  readonly checkoutId: string;
  /** The checkout number every order number starts with. */
  readonly number: string;
  readonly orders: readonly CompletedOrder[];
  readonly totalDue: Money;
}

/**
 * Checkout (architecture doc, "Checkout"), in one transaction: the cart is locked, Offers re-checks
 * every line for the address (price, tier, `canSell()`, delivery, minimum, stock) and Catalog each
 * product, each seller's part must reach its minimum order value, then one order per seller is
 * placed with the seller's delivery fee, its stock held and its payment opened (Payments freezes
 * the seller's InstaPay address on it); the cart closes and `checkout.CheckoutCompleted` goes out
 * with the orders' `orders.OrderPlaced` and the payments' `payments.PaymentOpened`. Any line that fails
 * rolls everything back with 409 `checkout.cart_out_of_date`, listing every affected line by
 * `lineId` (and seller by `sellerId`), as the cart's `issues` list them. Run inside the caller's
 * idempotency key, so a retried request answers the first checkout.
 */
export class Checkouts {
  constructor(
    private readonly carts: CartsRepository,
    private readonly pricing: CartPricing,
    private readonly addresses: AddressBook,
    private readonly orders: OrderPlacer,
    private readonly stock: StockHolds,
    private readonly payments: PaymentOpener,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  complete(
    actor: CartActor,
    input: CheckoutInput,
    now: Date = new Date(),
  ): Promise<CompletedCheckout> {
    return this.uow.run(async () => {
      await this.pricing.assertMayOrder(actor.organizationId);
      if (await this.pricing.verificationRequired(actor.organizationId)) {
        throw new DomainError('checkout.buyer_not_verified');
      }
      const cart = await this.carts.lockOpen(actor.organizationId, actor.userId);
      const items = cart === undefined ? [] : await this.carts.items(cart.id);
      if (cart === undefined || items.length === 0) throw new DomainError('checkout.cart_empty');
      const address = await this.addresses.address(actor.organizationId, input.addressId);
      if (address === undefined) throw unknownAddress();

      const prices = await this.pricing.price(items, address.regionCode);
      const summary = buildCart(items, prices.lines, prices.sellers, {
        hasAddress: true,
        verificationRequired: false,
        organizationBlocked: false,
      });
      if (summary.issues.length > 0) throw outOfDate(summary.issues);
      const sellerIds = summary.groups.map((group) => group.seller.sellerId);
      const methods = await this.payments.methodsFor(sellerIds);
      const payments = paymentIssues(sellerIds, input.payments, methods);
      if (payments.length > 0) {
        throw new DomainError('common.validation_failed', { count: payments.length }, payments);
      }

      const checkoutId = uuidv7(now.getTime());
      const placed: { group: CartGroup; order: PlacedOrder; payment: OpenedPayment }[] = [];
      for (const group of summary.groups) {
        const order = await this.placeOrder(checkoutId, actor, input, group, now);
        await this.hold(order, group, now);
        const payment = await this.payments.open({
          orderId: order.order.id,
          orderNumber: order.order.number,
          checkoutId,
          organizationId: actor.organizationId,
          sellerId: order.order.sellerId,
          sellerIsPlatform: order.order.sellerIsPlatform,
          method: order.order.paymentMethod,
          amount: order.totals.totalDue,
        });
        placed.push({ group, order, payment });
      }
      const first = placed[0];
      if (first === undefined) throw new Error('A checkout with lines placed no order');
      const number = String(first.order.checkoutNumber);
      const totalDue = placed.reduce(
        (total, { order }) => total.plus(order.totals.totalDue),
        Money.zero(),
      );
      await this.carts.insertCheckout({
        id: checkoutId,
        cartId: cart.id,
        organizationId: actor.organizationId,
        placedBy: actor.userId,
        number: first.order.checkoutNumber,
        orderCount: placed.length,
        totalDue,
      });
      await this.carts.checkOut(cart.id, checkoutId, now);

      const orders = placed.map(({ order, payment }): CompletedOrder => ({
        orderId: order.order.id,
        number: order.order.number,
        sellerId: order.order.sellerId,
        sellerName: order.order.sellerName,
        paymentMethod: order.order.paymentMethod,
        paymentId: payment.id,
        instapayAddress: payment.instapayAddress,
        linesTotal: order.totals.linesTotal,
        deliveryFee: order.totals.deliveryFee,
        totalDue: order.totals.totalDue,
        lineCount: order.totals.lineCount,
      }));
      await this.events.publish({
        type: 'checkout.CheckoutCompleted',
        aggregateType: 'checkout',
        aggregateId: checkoutId,
        sequenceNumber: 1,
        payload: {
          checkoutId,
          number,
          cartId: cart.id,
          organizationId: actor.organizationId,
          lineCount: items.length,
          totalDue: totalDue.toJSON(),
          orders: orders.map((order) => ({
            orderId: order.orderId,
            number: order.number,
            sellerId: order.sellerId,
            paymentMethod: order.paymentMethod,
            paymentId: order.paymentId,
            totalDue: order.totalDue.toJSON(),
          })),
        },
      });
      return { checkoutId, number, orders, totalDue };
    });
  }

  private placeOrder(
    checkoutId: string,
    actor: CartActor,
    input: CheckoutInput,
    group: CartGroup,
    now: Date,
  ): Promise<PlacedOrder> {
    const payment = input.payments.find((choice) => choice.sellerId === group.seller.sellerId);
    if (payment === undefined || group.seller.delivery === null) {
      throw new Error(
        `Seller ${group.seller.sellerId} passed the checks without a payment or delivery`,
      );
    }
    return this.orders.place(
      {
        checkoutId,
        organizationId: actor.organizationId,
        addressId: input.addressId,
        sellerId: group.seller.sellerId,
        paymentMethod: payment.method,
        deliveryFee: group.seller.delivery.fee,
        placedBy: actor.userId,
        lines: group.lines.map((line) => {
          if (line.facts.listUnitPrice === undefined || line.facts.leadTimeDays === null) {
            throw new Error(`Line ${line.item.id} passed the checks without its offer`);
          }
          return {
            offerId: line.item.offerId,
            productId: line.facts.productId,
            quantity: line.item.quantity,
            listUnitPrice: line.facts.listUnitPrice,
            unitPrice: line.unitPrice,
            tierMinQuantity: line.facts.tierMinQuantity,
            unitCost: line.facts.unitCost,
            leadTimeDays: line.facts.leadTimeDays,
          };
        }),
      },
      now,
    );
  }

  /**
   * Holds the order's stock. Another checkout may have taken the last packs since the re-check:
   * Offers' 409 `offers.insufficient_stock` becomes `checkout.cart_out_of_date` naming the cart's
   * lines, with how many packs are left.
   */
  private async hold(order: PlacedOrder, group: CartGroup, now: Date): Promise<void> {
    const items = order.lines.map((line) => ({
      orderLineId: line.id,
      offerId: line.offerId,
      quantity: line.quantity,
    }));
    try {
      await this.stock.reserve({ orderId: order.order.id, items }, now);
    } catch (error) {
      if (!(error instanceof DomainError) || error.code !== 'offers.insufficient_stock')
        throw error;
      const issues = error.errors.map((item): DomainErrorItem => {
        const index = Number(item.pointer?.split('/').at(-1));
        const offerId = items[index]?.offerId;
        const line = group.lines.find((candidate) => candidate.item.offerId === offerId);
        return {
          code: item.code,
          ...(item.params === undefined ? {} : { params: item.params }),
          ...(line === undefined ? {} : { records: { lineId: line.item.id } }),
        };
      });
      throw outOfDate(issues);
    }
  }
}

/** The payment Payments opened for a placed order. */
type OpenedPayment = Awaited<ReturnType<PaymentOpener['open']>>;

function outOfDate(issues: readonly DomainErrorItem[]): DomainError {
  return new DomainError('checkout.cart_out_of_date', { count: issues.length }, issues);
}
