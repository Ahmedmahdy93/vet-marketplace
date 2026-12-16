import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { Money, type Percent } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import {
  lineTotalOf,
  type Order,
  type OrderLine,
  orderNumber,
  orderPlacedPayload,
  type OrderTotals,
  type PaymentMethod,
  roundTotal,
  totalsOf,
} from '../domain/order.js';
import type {
  CommissionSource,
  EventPublisher,
  NewOrderLine,
  OrdersRepository,
  OrganizationSource,
  ProductSnapshots,
  SellerSource,
  SnapshotProduct,
  TaxRateSource,
} from './ports.js';

/** One line as checkout hands it over, with the prices Offers confirmed. */
export interface PlaceOrderLineInput {
  readonly offerId: string;
  readonly productId: string;
  readonly quantity: number;
  /** The offer's unit price. */
  readonly listUnitPrice: Money;
  /** The price charged per pack, after the tier. */
  readonly unitPrice: Money;
  /** The tier that set the price, or null for the list price. */
  readonly tierMinQuantity: number | null;
  /** The weighted average cost of own stock; null for a marketplace seller. */
  readonly unitCost: Money | null;
  /** The days the offer promises to need before shipping; the orders desk measures lateness by it. */
  readonly leadTimeDays: number;
  readonly quoteId?: string | null | undefined;
}

export interface PlaceOrderInput {
  readonly checkoutId: string;
  readonly organizationId: string;
  /** One of the organization's addresses; the order copies it. */
  readonly addressId: string;
  readonly sellerId: string;
  readonly paymentMethod: PaymentMethod;
  /** This seller's fee for the address's governorate. */
  readonly deliveryFee: Money;
  /** The user who checked out. */
  readonly placedBy: string;
  readonly lines: readonly PlaceOrderLineInput[];
}

export interface PlacedOrder {
  /** The checkout's number, which every order number of the checkout starts with (1042 for 1042-1). */
  readonly checkoutNumber: bigint;
  readonly order: Order;
  readonly lines: readonly OrderLine[];
  readonly totals: OrderTotals;
}

/**
 * Placing an order, a public interface of the module (architecture doc, "Order line snapshot").
 * Checkout calls `place` once per seller inside its own transaction, after Offers confirmed the
 * prices and held the stock; the unit of work joins that transaction, so the orders, the holds
 * and the checkout commit or roll back together. The order freezes everything a later reader
 * needs: the buyer's and the store's names and tax numbers, the address, each product's category,
 * barcode, pack and names, the VAT percent of the day, and the commission percent, amount and
 * source so a statement can explain every line. The checkout's number plus the order's position
 * in it make the order number (1042-1, 1042-2). `orders.OrderPlaced` is the order's first event.
 */
export class OrderPlacement {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly products: ProductSnapshots,
    private readonly taxRates: TaxRateSource,
    private readonly commission: CommissionSource,
    private readonly sellers: SellerSource,
    private readonly organizations: OrganizationSource,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async place(input: PlaceOrderInput, now: Date = new Date()): Promise<PlacedOrder> {
    if (input.lines.length === 0) throw new DomainError('orders.empty_order');
    const repeats = input.lines
      .map((line, index) => ({ line, index }))
      .filter(
        ({ line }, index, all) =>
          all.findIndex((other) => other.line.offerId === line.offerId) !== index,
      );
    if (repeats.length > 0) {
      throw new DomainError(
        'orders.duplicate_offer',
        {},
        repeats.map(({ index }): DomainErrorItem => ({
          pointer: `/lines/${String(index)}/offerId`,
          code: 'orders.duplicate_offer',
        })),
      );
    }
    for (const line of input.lines) {
      if (!Number.isInteger(line.quantity) || line.quantity < 1) {
        throw new Error(
          `An order line needs a whole quantity of 1 or more, not ${String(line.quantity)}`,
        );
      }
      if (!Number.isInteger(line.leadTimeDays) || line.leadTimeDays < 0) {
        throw new Error(
          `An order line needs a whole lead time of 0 days or more, not ${String(line.leadTimeDays)}`,
        );
      }
    }
    return this.uow.run(async () => {
      const organization = await this.organizations.find(input.organizationId);
      if (organization === undefined) throw new DomainError('orders.unknown_organization');
      const shipTo = await this.organizations.address(input.organizationId, input.addressId);
      if (shipTo === undefined) throw new DomainError('orders.unknown_address');
      const seller = await this.sellers.find(input.sellerId);
      if (seller === undefined) throw new DomainError('orders.unknown_seller');
      const billing = await this.sellers.billingDetails(input.sellerId);
      const products = await this.snapshots(input.lines);
      const rates = await this.commission.ratesFor(
        input.sellerId,
        [...new Set(products.map((product) => product.categoryId))],
        now,
      );
      const vatPercents = await this.vatPercents(products);

      const checkoutNumber = await this.orders.checkoutNumber(input.checkoutId);
      const position = (await this.orders.countForCheckout(input.checkoutId)) + 1;
      const orderId = uuidv7(now.getTime());
      const lines = input.lines.map((line, index): NewOrderLine => {
        const product = products.find((candidate) => candidate.id === line.productId);
        if (product === undefined) throw new Error(`Product ${line.productId} was not loaded`);
        const rate = rates.get(product.categoryId) ?? rates.get(null);
        if (rate === undefined)
          throw new Error(`No commission rate for category ${product.categoryId}`);
        const lineTotal = lineTotalOf(line.unitPrice, line.quantity);
        return {
          id: uuidv7(now.getTime()),
          orderId,
          position: index + 1,
          offerId: line.offerId,
          quoteId: line.quoteId ?? null,
          productId: product.id,
          categoryId: product.categoryId,
          itemCode: product.barcode,
          packQuantity: product.packQuantity,
          packUnit: product.packUnitCode,
          quantity: line.quantity,
          listUnitPrice: line.listUnitPrice,
          unitPrice: line.unitPrice,
          tierMinQuantity: line.tierMinQuantity,
          taxCategory: product.taxCategory,
          vatPercent: vatPercents.get(product.taxCategory) ?? null,
          vatAmount: null,
          commissionPercent: rate.percent,
          commissionAmount: this.commission.commissionOn(lineTotal, rate.percent),
          commissionSource: { kind: rate.source.kind, id: rate.source.id },
          unitCost: line.unitCost,
          leadTimeDays: line.leadTimeDays,
          names: product.translations.map((translation) => ({
            languageCode: translation.languageCode,
            name: translation.name,
          })),
        };
      });
      const linesTotal = lines.reduce(
        (total, line) => total.plus(lineTotalOf(line.unitPrice, line.quantity)),
        Money.zero(),
      );
      const { roundingAmount } = roundTotal(linesTotal.plus(input.deliveryFee));

      const order = await this.orders.insert({
        id: orderId,
        number: orderNumber(checkoutNumber, position),
        checkoutId: input.checkoutId,
        checkoutPosition: position,
        organizationId: organization.id,
        organizationName: organization.name,
        sellerId: seller.id,
        sellerName: seller.name,
        sellerIsPlatform: seller.isPlatform,
        paymentMethod: input.paymentMethod,
        deliveryFee: input.deliveryFee,
        roundingAmount,
        shipTo: {
          regionCode: shipTo.regionCode,
          city: shipTo.city,
          addressLine: shipTo.addressLine,
          contactName: shipTo.contactName,
          phone: shipTo.phone,
        },
        sellerTaxNumber: billing?.taxNumber ?? null,
        sellerLegalName: billing?.legalName ?? null,
        sellerCommercialRegisterNumber: billing?.commercialRegisterNumber ?? null,
        sellerAddress:
          billing === undefined
            ? null
            : {
                regionCode: billing.regionCode,
                city: billing.city,
                addressLine: billing.addressLine,
              },
        buyerTaxNumber: organization.taxNumber,
        placedBy: input.placedBy,
      });
      const savedLines = await this.orders.insertLines(lines);
      await this.orders.insertStatusChange({
        orderId: order.id,
        fromStatus: null,
        toStatus: 'placed',
        actorKind: 'buyer',
        changedBy: input.placedBy,
        reason: null,
      });
      const totals = totalsOf(savedLines, order.deliveryFee, order.roundingAmount);
      await this.events.publish({
        type: 'orders.OrderPlaced',
        aggregateType: 'order',
        aggregateId: order.id,
        sequenceNumber: order.version,
        payload: orderPlacedPayload(order, savedLines, totals),
      });
      return { checkoutNumber, order, lines: savedLines, totals };
    });
  }

  /** Every line's product, in one read; 422 `orders.unknown_product` pointing at the lines the catalog does not know. */
  private async snapshots(
    lines: readonly PlaceOrderLineInput[],
  ): Promise<readonly SnapshotProduct[]> {
    const ids = [...new Set(lines.map((line) => line.productId))];
    const { products } = await this.products.list({ ids, includeDeleted: true, limit: ids.length });
    const known = new Set(products.map((product) => product.id));
    const missing = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => !known.has(line.productId));
    if (missing.length > 0) {
      throw new DomainError(
        'orders.unknown_product',
        {},
        missing.map(({ index }): DomainErrorItem => ({
          pointer: `/lines/${String(index)}/productId`,
          code: 'orders.unknown_product',
        })),
      );
    }
    return products;
  }

  /** The VAT percent of each tax category today; null for a category with no rate yet. */
  private async vatPercents(
    products: readonly SnapshotProduct[],
  ): Promise<ReadonlyMap<string, Percent | null>> {
    const percents = new Map<string, Percent | null>();
    for (const category of new Set(products.map((product) => product.taxCategory))) {
      const percent = this.taxRates.isKnown(category)
        ? await this.taxRates.percentOn(category)
        : undefined;
      percents.set(category, percent ?? null);
    }
    return percents;
  }
}
