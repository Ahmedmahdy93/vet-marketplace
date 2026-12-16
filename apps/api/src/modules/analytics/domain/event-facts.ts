import { DECIMAL_STRING_PATTERN, Money, PERCENT_PATTERN, Percent } from '@vet/money';
import { z } from 'zod';
import type { AcceptedQuote, CompletedCheckout, RegisteredUser } from './sink.js';

/**
 * What Analytics reads out of the events it archives (architecture doc, "Analytics"). Order and
 * line facts come only from `orders.OrderPlaced`, which Orders publishes for every seller order,
 * quote orders included, with its money as the order froze it; each later step of the order, the
 * claim or the statement fills its own columns. Names come from Sellers' and Catalog's events.
 * Payloads only ever gain properties, so the schemas below ignore what they do not read.
 */

/**
 * Events that change no data and come in great numbers (every search): they are counted as they
 * arrive, not archived. Only transient events belong here.
 */
const NOT_ARCHIVED: ReadonlySet<string> = new Set(['search.SearchPerformed']);

export function isArchived(type: string): boolean {
  return !NOT_ARCHIVED.has(type);
}

/** An archived event as the projector reads it back. */
export interface ArchivedEvent {
  readonly eventId: string;
  readonly type: string;
  readonly sequenceNumber: number;
  readonly occurredAt: Date;
  readonly payload: unknown;
  /** Who caused it: the user id of the event's actor, null when the system did. */
  readonly actorUserId: string | null;
}

/** A payload that is not what its type promises: retrying cannot fix it, a code change and a replay can. */
export class InvalidEventError extends Error {
  override readonly name = 'InvalidEventError';
}

/**
 * A step of something Analytics has not seen start yet, such as an order step before its
 * `OrderPlaced`: the projector tries again later.
 */
export class ProjectionNotReadyError extends Error {
  override readonly name = 'ProjectionNotReadyError';
}

const money = z
  .string()
  .regex(DECIMAL_STRING_PATTERN)
  .transform((value) => Money.of(value));
const percent = z
  .string()
  .regex(PERCENT_PATTERN)
  .transform((value) => Percent.of(value));
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const day = z.iso.date();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const id = z.uuid();
const names = z.record(z.string().min(2), z.object({ name: z.string().min(1) }));

export const ORDER_STEP_STATUSES = [
  'accepted',
  'rejected',
  'shipped',
  'delivered',
  'delivery_failed',
  'cancelled',
  'closed',
] as const;
export type OrderStepStatus = (typeof ORDER_STEP_STATUSES)[number];

export const ACTOR_KINDS = ['buyer', 'seller', 'staff', 'system'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

export const CLAIM_RESOLUTIONS = ['refund', 'replace', 'rejected'] as const;
export const ADJUSTMENT_KINDS = ['claim_refund', 'correction', 'carried_credit'] as const;

const placedLineSchema = z.object({
  orderLineId: id,
  position: z.int().min(1),
  offerId: id,
  quoteId: id.nullable(),
  productId: id,
  categoryId: id,
  quantity: z.int().min(1),
  listUnitPrice: money,
  unitPrice: money,
  lineTotal: money,
  vatPercent: percent.nullable(),
  commissionPercent: percent,
  commissionAmount: money,
});

const orderPlacedSchema = z.object({
  orderId: id,
  number: z.string().min(1),
  checkoutId: id,
  organizationId: id,
  sellerId: id,
  sellerIsPlatform: z.boolean(),
  status: z.string().min(1),
  paymentMethod: z.enum(['cod', 'instapay']),
  shipToRegionCode: z.string().min(1),
  placedAt: instant,
  linesTotal: money,
  deliveryFee: money,
  roundingAmount: money,
  totalDue: money,
  commissionTotal: money,
  lines: z.array(placedLineSchema).min(1),
});

const orderStepSchema = z.object({
  orderId: id,
  status: z.enum(ORDER_STEP_STATUSES),
  actorKind: z.enum(ACTOR_KINDS),
  changedAt: instant,
  /** `OrderClosed` only: when the delivery was recorded. */
  deliveredAt: instant.nullable().optional(),
});

const claimSchema = z.object({
  claimId: id,
  number: z.union([z.string().regex(/^\d+$/), z.int().min(1)]).transform(String),
  orderId: id,
  orderLineId: id,
  organizationId: id,
  sellerId: id,
  sellerIsPlatform: z.boolean(),
  productId: id,
  kind: z.enum(['defective', 'expired']),
  quantity: z.int().min(1),
  status: z.string().min(1),
  resolution: z.enum(CLAIM_RESOLUTIONS).nullable().optional(),
  refundAmount: money.nullable().optional(),
  decidedBy: z.enum(['seller', 'staff']).nullable().optional(),
  closedAt: instant.nullable().optional(),
});

const statementIssuedSchema = z.object({
  statementId: id,
  sellerId: id,
  month,
  lineCount: z.int().min(0),
  salesTotal: money,
  commissionTotal: money,
  adjustmentsTotal: money,
  vatAmount: money,
  totalDue: money,
  dueDate: day,
  status: z.enum(['open', 'settled']),
  issuedAt: instant,
  adjustments: z.array(
    z.object({
      adjustmentId: id,
      kind: z.enum(ADJUSTMENT_KINDS),
      amount: money,
      claimId: id.nullable(),
    }),
  ),
  /** Added with Analytics; a statement issued before lists none. */
  orderLineIds: z.array(id).optional(),
});

const statementChangeSchema = z.object({
  statementId: id,
  paidTotal: money,
  balance: money,
  status: z.enum(['open', 'settled']),
  overdueAt: instant.nullable().optional(),
});

const sellerSchema = z.object({
  sellerId: id,
  name: z.string().min(1),
  status: z.string().min(1),
  isPlatform: z.boolean(),
  regionCode: z.string().min(1),
});

const productSchema = z.object({
  productId: id,
  status: z.string().min(1),
  deleted: z.boolean(),
  categoryId: id.nullable(),
  brandId: id.nullable(),
  mergedIntoId: id.nullable().optional(),
  translations: names,
});

const termSchema = z.object({
  kind: z.string().min(1),
  termId: id,
  parentId: id.nullable(),
  deleted: z.boolean(),
  translations: names,
});

// The events that feed first-touch attribution and PostHog's server events.
const touchValue = z.string().min(1).max(253).nullable();
const userRegisteredSchema = z.object({
  userId: id,
  method: z.string().min(1),
  platform: z.string().min(1),
  preferredLanguage: z.string().min(2),
  // Accounts opened before attribution existed carry none.
  firstTouch: z
    .object({
      source: touchValue,
      medium: touchValue,
      campaign: touchValue,
      referrerDomain: touchValue,
    })
    .nullable()
    .optional(),
});

const userErasedSchema = z.object({ userId: id });

const organizationCreatedSchema = z.object({ organizationId: id, ownerUserId: id });

const checkoutCompletedSchema = z.object({
  checkoutId: id,
  organizationId: id,
  lineCount: z.int().min(1),
  orders: z.array(z.object({ paymentMethod: z.string().min(1) })).min(1),
});

const quoteAcceptedSchema = z.object({
  quoteId: id,
  requestId: id,
  organizationId: id,
  sellerId: id,
  orderId: id,
  paymentMethod: z.string().min(1),
  lineCount: z.int().min(1),
});

export interface Name {
  readonly languageCode: string;
  readonly name: string;
}

export type PlacedOrder = z.output<typeof orderPlacedSchema>;
export type PlacedLine = z.output<typeof placedLineSchema>;
export type OrderStep = z.output<typeof orderStepSchema>;
export type ClaimFacts = z.output<typeof claimSchema>;
export type IssuedStatement = z.output<typeof statementIssuedSchema>;
export type StatementChange = z.output<typeof statementChangeSchema>;

export interface SellerCopy {
  readonly sellerId: string;
  readonly storeName: string;
  readonly isPlatform: boolean;
  readonly status: string;
  readonly regionCode: string;
}

export interface ProductCopy {
  readonly productId: string;
  readonly categoryId: string | null;
  readonly brandId: string | null;
  readonly status: string;
  readonly deleted: boolean;
  readonly mergedIntoId: string | null;
  readonly names: readonly Name[];
}

export interface CategoryCopy {
  readonly categoryId: string;
  readonly parentId: string | null;
  readonly deleted: boolean;
  readonly names: readonly Name[];
}

/** What one archived event changes in Analytics' tables; `none` for the events no report reads. */
export type Projection =
  | { readonly kind: 'order_placed'; readonly order: PlacedOrder }
  | { readonly kind: 'order_step'; readonly step: OrderStep }
  | { readonly kind: 'claim_opened'; readonly claim: ClaimFacts }
  | { readonly kind: 'claim_step'; readonly step: ClaimStepKind; readonly claim: ClaimFacts }
  | { readonly kind: 'statement_issued'; readonly statement: IssuedStatement }
  | { readonly kind: 'statement_changed'; readonly change: StatementChange }
  | { readonly kind: 'seller'; readonly seller: SellerCopy }
  | { readonly kind: 'product'; readonly product: ProductCopy }
  | { readonly kind: 'category'; readonly category: CategoryCopy }
  | { readonly kind: 'user_registered'; readonly user: RegisteredUser }
  | { readonly kind: 'user_erased'; readonly userId: string }
  | {
      readonly kind: 'organization_created';
      readonly organizationId: string;
      readonly ownerUserId: string;
    }
  | {
      readonly kind: 'checkout_completed';
      readonly checkout: CompletedCheckout;
      readonly actorUserId: string | null;
    }
  | {
      readonly kind: 'quote_accepted';
      readonly quote: AcceptedQuote;
      readonly actorUserId: string | null;
    }
  | { readonly kind: 'none' };

export type ClaimStepKind = 'resolved' | 'disputed' | 'withdrawn' | 'closed';

const ORDER_STEP_EVENTS: ReadonlySet<string> = new Set([
  'orders.OrderAccepted',
  'orders.OrderRejected',
  'orders.OrderShipped',
  'orders.OrderDelivered',
  'orders.OrderDeliveryFailed',
  'orders.OrderCancelled',
  'orders.OrderClosed',
]);

const CLAIM_STEP_EVENTS: Readonly<Record<string, ClaimStepKind>> = {
  'claims.ClaimResolved': 'resolved',
  'claims.ClaimDisputed': 'disputed',
  'claims.ClaimWithdrawn': 'withdrawn',
  'claims.ClaimClosed': 'closed',
};

const SELLER_EVENTS: ReadonlySet<string> = new Set([
  'sellers.SellerUpdated',
  'sellers.SellerApproved',
  'sellers.SellerSuspended',
  'sellers.SellerReinstated',
  'sellers.SellerClosed',
]);

/** `ProductMerged` is the duplicate's last event: deleted, naming the survivor. */
const PRODUCT_EVENTS: ReadonlySet<string> = new Set([
  'catalog.ProductUpdated',
  'catalog.ProductPublished',
  'catalog.ProductMerged',
]);

const STATEMENT_CHANGE_EVENTS: ReadonlySet<string> = new Set([
  'commission.SettlementPaymentRecorded',
  'commission.SettlementOverdue',
]);

/** Reads what an archived event changes; throws InvalidEventError for a payload that does not parse. */
export function projectionOf(event: ArchivedEvent): Projection {
  const { type } = event;
  if (type === 'orders.OrderPlaced') {
    return { kind: 'order_placed', order: parse(orderPlacedSchema, event) };
  }
  if (ORDER_STEP_EVENTS.has(type))
    return { kind: 'order_step', step: parse(orderStepSchema, event) };
  if (type === 'claims.ClaimOpened') {
    return { kind: 'claim_opened', claim: parse(claimSchema, event) };
  }
  const claimStep = CLAIM_STEP_EVENTS[type];
  if (claimStep !== undefined) {
    return { kind: 'claim_step', step: claimStep, claim: parse(claimSchema, event) };
  }
  if (type === 'commission.SettlementIssued') {
    return { kind: 'statement_issued', statement: parse(statementIssuedSchema, event) };
  }
  if (STATEMENT_CHANGE_EVENTS.has(type)) {
    return { kind: 'statement_changed', change: parse(statementChangeSchema, event) };
  }
  if (SELLER_EVENTS.has(type)) {
    const seller = parse(sellerSchema, event);
    return {
      kind: 'seller',
      seller: {
        sellerId: seller.sellerId,
        storeName: seller.name,
        isPlatform: seller.isPlatform,
        status: seller.status,
        regionCode: seller.regionCode,
      },
    };
  }
  if (PRODUCT_EVENTS.has(type)) {
    const product = parse(productSchema, event);
    return {
      kind: 'product',
      product: {
        productId: product.productId,
        categoryId: product.categoryId,
        brandId: product.brandId,
        status: product.status,
        deleted: product.deleted,
        mergedIntoId: product.mergedIntoId ?? null,
        names: namesOf(product.translations),
      },
    };
  }
  if (type === 'identity.UserRegistered') {
    const user = parse(userRegisteredSchema, event);
    return {
      kind: 'user_registered',
      user: {
        userId: user.userId,
        method: user.method,
        platform: user.platform,
        language: user.preferredLanguage,
        firstTouch: user.firstTouch ?? null,
      },
    };
  }
  if (type === 'identity.UserErased') {
    return { kind: 'user_erased', userId: parse(userErasedSchema, event).userId };
  }
  if (type === 'organizations.OrganizationCreated') {
    const created = parse(organizationCreatedSchema, event);
    return {
      kind: 'organization_created',
      organizationId: created.organizationId,
      ownerUserId: created.ownerUserId,
    };
  }
  if (type === 'checkout.CheckoutCompleted') {
    return {
      kind: 'checkout_completed',
      checkout: parse(checkoutCompletedSchema, event),
      actorUserId: event.actorUserId,
    };
  }
  if (type === 'quotes.QuoteAccepted') {
    return {
      kind: 'quote_accepted',
      quote: parse(quoteAcceptedSchema, event),
      actorUserId: event.actorUserId,
    };
  }
  if (type === 'catalog.CatalogTermUpdated') {
    const term = parse(termSchema, event);
    if (term.kind !== 'category') return { kind: 'none' };
    return {
      kind: 'category',
      category: {
        categoryId: term.termId,
        parentId: term.parentId,
        deleted: term.deleted,
        names: namesOf(term.translations),
      },
    };
  }
  return { kind: 'none' };
}

function parse<Schema extends z.ZodType>(schema: Schema, event: ArchivedEvent): z.output<Schema> {
  const parsed = schema.safeParse(event.payload);
  if (parsed.success) return parsed.data;
  // Paths and messages only: an error never carries the values it found.
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || '(payload)'} ${issue.message}`)
    .join('; ');
  throw new InvalidEventError(`${event.type} ${event.eventId} does not parse: ${issues}`);
}

function namesOf(translations: Record<string, { readonly name: string }>): Name[] {
  return Object.entries(translations)
    .map(([languageCode, { name }]) => ({ languageCode, name }))
    .sort((a, b) => a.languageCode.localeCompare(b.languageCode));
}

/** The quote an order came from: quote orders carry it on every line. */
export function quoteOf(order: PlacedOrder): string | null {
  return order.lines.find((line) => line.quoteId !== null)?.quoteId ?? null;
}

/** The first day of a `yyyy-mm` month, as the facts store a statement's period. */
export function firstDayOf(yearMonth: string): string {
  return `${yearMonth}-01`;
}
