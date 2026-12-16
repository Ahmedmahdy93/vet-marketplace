/** Pure helpers for the buyer's cart, checkout and orders: paths, form values and API bodies. */

import { adminPath } from '@/lib/admin/forms';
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

/** The order's invoice, which exists once the order is delivered (`hasInvoice`). */
export const invoicePath = (organizationId: string, orderId: string): string =>
  `${orderPath(organizationId, orderId)}/invoice`;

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

/** An order has an invoice once it is delivered, and keeps it when the claim window closes it. */
export const INVOICED_STATUSES = ['delivered', 'closed'] as const satisfies readonly OrderStatus[];

export const hasInvoice = (status: OrderStatus): boolean =>
  (INVOICED_STATUSES as readonly string[]).includes(status);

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
export const isProofStatus = (value: unknown): value is ProofStatus =>
  typeof value === 'string' && (PROOF_STATUSES as readonly string[]).includes(value);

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

/** Opens a proof's receipt for the buyer: a route that answers with a short-lived link. */
export const buyerProofPath = (organizationId: string, orderId: string, proofId: string): string =>
  `${orderPath(organizationId, orderId)}/proofs/${proofId}`;

// The orders and payments desks of the store's team and of staff

export const OVERDUE_FILTERS = ['any', 'not_accepted', 'not_shipped'] as const;
export type OverdueFilter = (typeof OVERDUE_FILTERS)[number];

const isOverdueFilter = (value: string): value is OverdueFilter =>
  (OVERDUE_FILTERS as readonly string[]).includes(value);

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ORDER_NUMBER = /^[0-9]{1,18}(-[0-9]{1,4})?$/;

/** The store's or staff's view of the orders: the buyer's filter, late orders, and for staff more. */
export interface DeskOrderFilter extends OrderFilter {
  readonly overdue?: OverdueFilter;
  readonly sellerId?: string;
  readonly organizationId?: string;
  /** Cairo days, both included. */
  readonly placedFrom?: string;
  readonly placedTo?: string;
  /** An order number (1042-1) or a checkout's (1042). */
  readonly number?: string;
}

export function deskOrderFilterFrom(query: Query): DeskOrderFilter {
  const overdue = first(query, 'overdue');
  const sellerId = first(query, 'sellerId');
  const organizationId = first(query, 'organizationId');
  const placedFrom = first(query, 'placedFrom');
  const placedTo = first(query, 'placedTo');
  const number = first(query, 'number');
  return {
    ...orderFilterFrom(query),
    ...(isOverdueFilter(overdue) && { overdue }),
    ...(UUID.test(sellerId) && { sellerId: sellerId.toLowerCase() }),
    ...(UUID.test(organizationId) && { organizationId: organizationId.toLowerCase() }),
    ...(DAY.test(placedFrom) && { placedFrom }),
    ...(DAY.test(placedTo) && { placedTo }),
    ...(ORDER_NUMBER.test(number) && { number }),
  };
}

/** A desk list at `path` with `filter` applied; `cursor` asks for the page after it. */
export const deskOrdersHref = (path: string, filter: DeskOrderFilter, cursor?: string): string =>
  href(path, {
    status: filter.status,
    overdue: filter.overdue,
    sellerId: filter.sellerId,
    organizationId: filter.organizationId,
    placedFrom: filter.placedFrom,
    placedTo: filter.placedTo,
    number: filter.number,
    cursor,
  });

/** The same filters for every store and buyer, from the first page: what "show all" opens. */
export function withoutParties({
  status,
  overdue,
  placedFrom,
  placedTo,
  number,
}: DeskOrderFilter): DeskOrderFilter {
  return {
    ...(status !== undefined && { status }),
    ...(overdue !== undefined && { overdue }),
    ...(placedFrom !== undefined && { placedFrom }),
    ...(placedTo !== undefined && { placedTo }),
    ...(number !== undefined && { number }),
  };
}

/** Whether anything narrows a list beyond its page: any filter but the cursor. */
export const isFiltered = (filter: object): boolean =>
  Object.entries(filter).some(([key, value]) => key !== 'cursor' && value !== undefined);

/** The query the API takes for a desk list: only what is set. */
export function deskOrderQuery(filter: DeskOrderFilter): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'string' && value !== '') query[key] = value;
  }
  return query;
}

const BOOLEAN_TEXT = ['true', 'false'] as const;
type BooleanText = (typeof BOOLEAN_TEXT)[number];
const isBooleanText = (value: string): value is BooleanText =>
  (BOOLEAN_TEXT as readonly string[]).includes(value);

export const isPaymentStatus = (value: unknown): value is PaymentStatus =>
  typeof value === 'string' && (PAYMENT_STATUSES as readonly string[]).includes(value);

export interface PaymentFilter {
  readonly status?: PaymentStatus;
  readonly method?: PaymentMethod;
  /** Payments with a proof waiting for review ('true') or without one ('false'). */
  readonly proofSubmitted?: BooleanText;
  /** Staff: the platform store's own payments ('true') or the sellers' ('false'). */
  readonly ownStock?: BooleanText;
  readonly sellerId?: string;
  readonly organizationId?: string;
  readonly cursor?: string;
}

export function paymentFilterFrom(query: Query): PaymentFilter {
  const status = first(query, 'status');
  const method = first(query, 'method');
  const proofSubmitted = first(query, 'proofSubmitted');
  const ownStock = first(query, 'ownStock');
  const sellerId = first(query, 'sellerId');
  const organizationId = first(query, 'organizationId');
  const cursor = first(query, 'cursor');
  return {
    ...(isPaymentStatus(status) && { status }),
    ...(isPaymentMethod(method) && { method }),
    ...(isBooleanText(proofSubmitted) && { proofSubmitted }),
    ...(isBooleanText(ownStock) && { ownStock }),
    ...(UUID.test(sellerId) && { sellerId: sellerId.toLowerCase() }),
    ...(UUID.test(organizationId) && { organizationId: organizationId.toLowerCase() }),
    ...(UUID.test(cursor) && { cursor: cursor.toLowerCase() }),
  };
}

export const paymentsHref = (path: string, filter: PaymentFilter, cursor?: string): string =>
  href(path, {
    status: filter.status,
    method: filter.method,
    proofSubmitted: filter.proofSubmitted,
    ownStock: filter.ownStock,
    sellerId: filter.sellerId,
    organizationId: filter.organizationId,
    cursor,
  });

export function paymentQuery(filter: PaymentFilter): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'string' && value !== '') query[key] = value;
  }
  return query;
}

/** The statuses an order moves to by a person's step, as the API names them in `nextStatuses`. */
export const STEP_STATUSES = [
  'accepted',
  'rejected',
  'shipped',
  'delivered',
  'delivery_failed',
  'cancelled',
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const isStepStatus = (value: unknown): value is StepStatus =>
  typeof value === 'string' && (STEP_STATUSES as readonly string[]).includes(value);

/** The store's route for each step. */
export const SELLER_STEP_ROUTES = {
  accepted: 'accept',
  rejected: 'reject',
  shipped: 'ship',
  delivered: 'deliver',
  delivery_failed: 'fail-delivery',
  cancelled: 'cancel',
} as const satisfies Record<StepStatus, string>;

/**
 * The steps the store must explain, because the buyer reads why: a rejection, a failed delivery
 * and a cancellation. Staff explain every step they take.
 */
export const SELLER_REASON_STEPS = [
  'rejected',
  'delivery_failed',
  'cancelled',
] as const satisfies readonly StepStatus[];

export const stepNeedsReason = (status: StepStatus): boolean =>
  (SELLER_REASON_STEPS as readonly StepStatus[]).includes(status);

/** The order steps the reader may take now, in the API's order, from the order's `nextStatuses`. */
export const stepsOf = (nextStatuses: readonly string[]): StepStatus[] =>
  STEP_STATUSES.filter((status) => nextStatuses.includes(status));

export const MAX_REASON_LENGTH = 500;
export const MAX_COURIER_LENGTH = 100;

export interface StepValues {
  reason: string;
  courierName: string;
  trackingNumber: string;
}

const optional = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? undefined : trimmed;
};

/**
 * The body of a step: the version read, the reason when given, and for shipping the courier and
 * the tracking number when given. The API decides which steps need a reason.
 */
export function stepBody(
  status: StepStatus,
  version: number,
  values: Partial<StepValues>,
): { version: number; reason?: string; courierName?: string; trackingNumber?: string } {
  const reason = optional(values.reason);
  const courierName = status === 'shipped' ? optional(values.courierName) : undefined;
  const trackingNumber = status === 'shipped' ? optional(values.trackingNumber) : undefined;
  return {
    version,
    ...(reason !== undefined && { reason }),
    ...(courierName !== undefined && { courierName }),
    ...(trackingNumber !== undefined && { trackingNumber }),
  };
}

/** A refund's body: the version read and the reference of the transfer back, if any. */
export function refundBody(
  version: number,
  reference: string,
): { version: number; reference: string | null } {
  const trimmed = reference.trim();
  return { version, reference: trimmed === '' ? null : trimmed };
}

/**
 * Where the store's InstaPay money goes: the address typed, or null when the person turns InstaPay
 * off. An empty address is sent as it is, so the API names the field instead of a save turning
 * InstaPay off unasked.
 */
export function instapayBody(
  address: string,
  version: number,
  turnOff: boolean,
): { address: string | null; version: number } {
  return { address: turnOff ? null : address.trim(), version };
}

// The staff desks

export const deskOrdersPath = (): string => adminPath('/orders');
export const deskOrderPath = (orderId: string): string => adminPath(`/orders/${orderId}`);
export const deskInvoicePath = (orderId: string): string => `${deskOrderPath(orderId)}/invoice`;
/** Opens a proof's receipt for staff: a route that answers with a short-lived link. */
export const deskProofPath = (orderId: string, proofId: string): string =>
  adminPath(`/orders/${orderId}/proofs/${proofId}`);
export const deskPaymentsPath = (): string => adminPath('/payments');

// The invoice

/** A name the invoice prints, keyed by language code. */
export type InvoiceNames = Readonly<Record<string, string>>;

/** The languages an invoice is printed in: the reader's first, then the others the API gave, of those the app speaks. */
export function invoiceLanguages<L extends string>(
  reader: L,
  given: readonly string[],
  spoken: readonly L[],
): L[] {
  const others = given.filter(
    (language): language is L =>
      language !== reader && (spoken as readonly string[]).includes(language),
  );
  return [reader, ...others];
}

/**
 * The name in `language`, else in the first language that has one: an old product may lack a
 * language that came later. Undefined only when there is no name at all.
 */
export function nameIn(names: InvoiceNames, language: string): string | undefined {
  return names[language] ?? Object.values(names)[0];
}

/**
 * An address's street and city on one line, joined with the comma of the script they are written
 * in (an Arabic comma when either has Arabic letters), whatever the reader's language.
 */
export function addressText(addressLine: string, city: string): string {
  const arabic = /[\u0600-\u06FF]/u.test(addressLine + city);
  return [addressLine, city].join(arabic ? '، ' : ', ');
}

/** Whether the invoice itemizes VAT: once any line carries its VAT amount. Until then it shows none. */
export const vatItemized = (lines: readonly { readonly vatAmount: string | null }[]): boolean =>
  lines.some((line) => line.vatAmount !== null);
