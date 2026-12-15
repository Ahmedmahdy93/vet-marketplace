/** Pure helpers for the buyer's cart, checkout and orders: paths, form values and API bodies. */

import { organizationPath } from '@/lib/organizations/forms';

// Paths

/** The door to the cart from the header: it sends a person with one organization to its cart. */
export const CART_ENTRY_PATH = '/cart';

export const cartPath = (organizationId: string): string =>
  organizationPath(organizationId, '/cart');

export const ordersPath = (organizationId: string): string =>
  organizationPath(organizationId, '/orders');

export const orderPath = (organizationId: string, orderId: string): string =>
  organizationPath(organizationId, `/orders/${orderId}`);

/** Where a person goes from the cart's door: the only organization's cart, else nowhere yet. */
export function cartEntry(organizations: readonly { readonly id: string }[]): string | undefined {
  const [only, ...others] = organizations;
  return only !== undefined && others.length === 0 ? cartPath(only.id) : undefined;
}

// Statuses

export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'rejected',
  'shipped',
  'delivered',
  'delivery_failed',
  'cancelled',
  'closed',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const isOrderStatus = (value: unknown): value is OrderStatus =>
  typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value);

type BadgeVariant = 'neutral' | 'success' | 'warning' | 'destructive' | 'outline';

/** Waiting on someone is a warning, a happy ending a success, an order that ended unfilled red. */
export const BADGE_OF_ORDER_STATUS = {
  placed: 'warning',
  accepted: 'outline',
  shipped: 'outline',
  delivered: 'success',
  closed: 'success',
  rejected: 'destructive',
  cancelled: 'destructive',
  delivery_failed: 'destructive',
} as const satisfies Record<OrderStatus, BadgeVariant>;

export const PAYMENT_STATUSES = [
  'pending',
  'confirmed',
  'failed',
  'refund_due',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const BADGE_OF_PAYMENT_STATUS = {
  pending: 'warning',
  confirmed: 'success',
  failed: 'neutral',
  refund_due: 'warning',
  refunded: 'neutral',
} as const satisfies Record<PaymentStatus, BadgeVariant>;

export const PROOF_STATUSES = ['submitted', 'accepted', 'rejected'] as const;
export type ProofStatus = (typeof PROOF_STATUSES)[number];

export const BADGE_OF_PROOF_STATUS = {
  submitted: 'warning',
  accepted: 'success',
  rejected: 'destructive',
} as const satisfies Record<ProofStatus, BadgeVariant>;

export const PAYMENT_METHODS = ['cod', 'instapay'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const isPaymentMethod = (value: unknown): value is PaymentMethod =>
  typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value);

// Lists

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const href = (path: string, entries: Record<string, string | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

export interface OrderFilter {
  readonly status?: OrderStatus;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

export function orderFilterFrom(query: Query): OrderFilter {
  const status = first(query, 'status');
  const cursor = first(query, 'cursor');
  return {
    ...(isOrderStatus(status) && { status }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

/** The organization's orders with `filter` applied; `cursor` asks for the page after it. */
export const ordersHref = (organizationId: string, filter: OrderFilter, cursor?: string): string =>
  href(ordersPath(organizationId), { status: filter.status, cursor });

/** The orders page right after a checkout, which says what was placed. */
export const placedHref = (organizationId: string, checkoutNumber: string): string =>
  href(ordersPath(organizationId), { placed: checkoutNumber });

/** The checkout number of `?placed=`, digits only. */
export function placedFrom(query: Query): string | undefined {
  const placed = first(query, 'placed');
  return /^\d{1,12}$/.test(placed) ? placed : undefined;
}

/** The cart right after a reorder, which says how many lines did not come back. */
export const reorderedHref = (organizationId: string, added: number, skipped: number): string =>
  href(cartPath(organizationId), { added: String(added), skipped: String(skipped) });

export interface ReorderNote {
  readonly added: number;
  readonly skipped: number;
}

export function reorderNoteFrom(query: Query): ReorderNote | undefined {
  const added = first(query, 'added');
  const skipped = first(query, 'skipped');
  if (!/^\d{1,4}$/.test(added) || !/^\d{1,4}$/.test(skipped)) return undefined;
  return { added: Number(added), skipped: Number(skipped) };
}

// Cart

/** What the product page's form sends: whose cart, and how many packs. */
export interface AddToCartValues {
  organizationId: string;
  quantity: string;
}

/** A whole number of packs from a form field; 0 when it is not one (the API then answers 422). */
export function quantityFrom(value: FormDataEntryValue | null): number {
  const quantity = typeof value === 'string' ? Number(value.trim()) : Number.NaN;
  return Number.isSafeInteger(quantity) && quantity >= 1 ? quantity : 0;
}

/** An issue of the cart, in the shape of the API's `errors[]`: `lineId` or `sellerId` say what it is about. */
export interface CartIssue {
  readonly code: string;
  readonly detail: string;
  readonly [key: string]: unknown;
}

const idOf = (issue: CartIssue, key: 'lineId' | 'sellerId'): string | undefined => {
  const value = issue[key];
  return typeof value === 'string' ? value : undefined;
};

export const lineIssues = (issues: readonly CartIssue[], lineId: string): CartIssue[] =>
  issues.filter((issue) => idOf(issue, 'lineId') === lineId);

export const sellerIssues = (issues: readonly CartIssue[], sellerId: string): CartIssue[] =>
  issues.filter(
    (issue) => idOf(issue, 'lineId') === undefined && idOf(issue, 'sellerId') === sellerId,
  );

/** The issues about the whole cart, such as a missing address. */
export const cartIssues = (issues: readonly CartIssue[]): CartIssue[] =>
  issues.filter(
    (issue) => idOf(issue, 'lineId') === undefined && idOf(issue, 'sellerId') === undefined,
  );

/**
 * The lines whose price moved since the buyer agreed to it, at today's price: what confirming
 * the new prices sends. A line no longer sold has nothing to confirm.
 */
export function priceChanges(
  lines: readonly {
    readonly id: string;
    readonly orderable: boolean;
    readonly unitPrice: string;
    readonly confirmedUnitPrice: string;
  }[],
): { lineId: string; unitPrice: string }[] {
  return lines
    .filter((line) => line.orderable && line.unitPrice !== line.confirmedUnitPrice)
    .map((line) => ({ lineId: line.id, unitPrice: line.unitPrice }));
}

// Checkout

/**
 * The checkout's body: the address the cart delivers to and one payment method per seller, from
 * the `method-<sellerId>` fields. A seller without a valid choice is left out, so the API names
 * it (422 `checkout.payment_method_missing`).
 */
export function checkoutBody(
  formData: FormData,
  sellerIds: readonly string[],
): { addressId: string; payments: { sellerId: string; method: PaymentMethod }[] } {
  const addressId = formData.get('addressId');
  const payments: { sellerId: string; method: PaymentMethod }[] = [];
  for (const sellerId of sellerIds) {
    const method = formData.get(`method-${sellerId}`);
    if (isPaymentMethod(method)) payments.push({ sellerId, method });
  }
  return { addressId: typeof addressId === 'string' ? addressId : '', payments };
}

/** What the API takes as an `Idempotency-Key`: 8 to 255 visible ASCII characters. */
export const isIdempotencyKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[!-~]{8,255}$/.test(value);

// Orders

export const MAX_CANCEL_REASON_LENGTH = 500;

/** A buyer's cancellation; the reason is optional and the seller reads it. */
export function cancelBody(reason: string, version: number): { version: number; reason?: string } {
  const trimmed = reason.trim();
  return trimmed === '' ? { version } : { version, reason: trimmed };
}

// Payment proofs

export const PROOF_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_PROOF_BYTES = 10 * 1_048_576;
export const MAX_PROOF_REFERENCE_LENGTH = 100;
/** As the API takes it: visible ASCII, inner spaces allowed. */
export const PROOF_REFERENCE_PATTERN = '[!-~]([ -~]{0,98}[!-~])?';

export interface ProofValues {
  reference: string;
  uploadKey: string;
}

/** A transfer proof: the InstaPay reference, the receipt's upload key, or both. */
export function proofBody(values: { reference?: string; uploadKey?: string }): {
  reference: string | null;
  uploadKey: string | null;
} {
  const reference = values.reference?.trim() ?? '';
  const uploadKey = values.uploadKey?.trim() ?? '';
  return {
    reference: reference === '' ? null : reference,
    uploadKey: uploadKey === '' ? null : uploadKey,
  };
}
