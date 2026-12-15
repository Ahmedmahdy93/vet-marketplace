import { DomainError } from '@vet/contracts';
import { Money } from '@vet/money';
import type { StockLevel } from './offer.js';

export const MAX_RECEIPT_REFERENCE_LENGTH = 120;

/**
 * One delivery of the platform's own stock into an offer (architecture doc, "Stock": own-stock
 * receipts raise `on_hand` and update the weighted `average_cost`). Append-only: the count and
 * the average cost right after are kept on the row, so the history explains every level.
 */
export interface StockReceipt {
  readonly id: string;
  readonly offerId: string;
  /** Packs received. */
  readonly quantity: number;
  /** What each pack cost; zero for free goods. */
  readonly unitCost: Money;
  /** The supplier's invoice or delivery note number. */
  readonly reference: string | null;
  /** The day the packs came, YYYY-MM-DD. */
  readonly receivedOn: string;
  readonly onHandAfter: number;
  readonly averageCostAfter: Money;
  /** The staff member who recorded it. */
  readonly recordedBy: string;
  readonly createdAt: Date;
}

/** A stock level once a receipt has given it a cost. */
export type CostedStockLevel = StockLevel & { readonly averageCost: Money };

/** 422 `offers.invalid_cost` for a cost that is negative or has more than two decimals. */
export function costOf(raw: string): Money {
  let cost: Money;
  try {
    cost = Money.of(raw);
  } catch {
    throw invalidCost();
  }
  if (cost.isNegative() || !cost.round(2).eq(cost)) throw invalidCost();
  return cost;
}

function invalidCost(): DomainError {
  return new DomainError('offers.invalid_cost', undefined, [
    { pointer: '/unitCost', code: 'offers.invalid_cost' },
  ]);
}

/**
 * The weighted average cost after `quantity` packs at `unitCost` join a shelf of `stock.onHand`
 * packs that cost `stock.averageCost` each. Before the first receipt no cost is known (null), so
 * the receipt's cost then stands for everything on the shelf. Kept at the stored precision
 * (5 decimals), so the value of the stock never drifts by rounding.
 */
export function averageCostAfter(
  stock: Pick<StockLevel, 'onHand' | 'averageCost'>,
  quantity: number,
  unitCost: Money,
): Money {
  if (stock.averageCost === null) return unitCost;
  const held = stock.averageCost.times(BigInt(stock.onHand));
  const received = unitCost.times(BigInt(quantity));
  return held.plus(received).dividedBy(BigInt(stock.onHand + quantity));
}

/** The stock after a receipt: the packs added, the cost averaged, nothing else touched. */
export function stockAfterReceipt(
  stock: StockLevel,
  quantity: number,
  unitCost: Money,
): CostedStockLevel {
  return {
    ...stock,
    onHand: stock.onHand + quantity,
    averageCost: averageCostAfter(stock, quantity, unitCost),
  };
}
