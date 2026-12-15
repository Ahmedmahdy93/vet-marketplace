import { DomainError } from '@vet/contracts';
import type { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { type Payment, type PaymentMethod, paymentPayload } from '../domain/payment.js';
import type { EventPublisher, InstapayAccountsRepository, PaymentsRepository } from './ports.js';

/** What checkout knows about an order when it opens the order's payment. */
export interface OpenPaymentInput {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly checkoutId: string;
  readonly organizationId: string;
  readonly sellerId: string;
  readonly sellerIsPlatform: boolean;
  readonly method: PaymentMethod;
  /** The order's total due. */
  readonly amount: Money;
}

/**
 * The payment side of an order, for the modules that place and move orders (Payments' public
 * interface): which methods a seller takes, the payment checkout opens for each order it places,
 * in its own transaction, and whether an order's payment is confirmed, which an InstaPay order
 * needs before it ships (architecture doc, "Payments").
 */
export class OrderPayments {
  constructor(
    private readonly payments: PaymentsRepository,
    private readonly accounts: InstapayAccountsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** Cash on delivery for every seller; InstaPay for a seller whose InstaPay address is set. */
  async methodsFor(
    sellerIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly PaymentMethod[]>> {
    const accounts = await this.accounts.findMany(sellerIds);
    return new Map(
      sellerIds.map((sellerId) => [
        sellerId,
        (accounts.get(sellerId)?.address ?? null) === null ? ['cod'] : ['cod', 'instapay'],
      ]),
    );
  }

  /**
   * Opens the order's payment, pending, with the seller's InstaPay address of this moment for an
   * InstaPay order (422 `payments.instapay_unavailable` when the seller has none, which checkout
   * checks before), and publishes `payments.PaymentOpened`. Joins the caller's transaction.
   */
  open(input: OpenPaymentInput): Promise<Payment> {
    return this.uow.run(async () => {
      let instapayAddress: string | null = null;
      if (input.method === 'instapay') {
        instapayAddress = (await this.accounts.find(input.sellerId))?.address ?? null;
        if (instapayAddress === null) throw new DomainError('payments.instapay_unavailable');
      }
      const payment = await this.payments.insert({ ...input, instapayAddress });
      await this.events.publish({
        type: 'payments.PaymentOpened',
        aggregateType: 'payment',
        aggregateId: payment.id,
        sequenceNumber: payment.version,
        payload: paymentPayload(payment),
      });
      return payment;
    });
  }

  /**
   * Where the order's buyer sends an InstaPay transfer: the seller's address frozen on the order's
   * payment, or null for cash on delivery (Notifications puts it in the order's acceptance message).
   */
  async instapayAddressFor(orderId: string): Promise<string | null> {
    return (await this.payments.forOrder(orderId))?.instapayAddress ?? null;
  }

  /** Whether the order's payment is in: confirmed, and not owed back. */
  async isConfirmed(orderId: string): Promise<boolean> {
    return (await this.payments.forOrder(orderId))?.status === 'confirmed';
  }
}
