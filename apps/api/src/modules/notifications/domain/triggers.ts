import { z } from 'zod';
import type { MessageValues } from './render.js';
import type { TemplateKey } from './template.js';

/** The events that send a message (spec: "Notifications by SMS and WhatsApp for order confirmed, shipped and delivered"). */
export const NOTIFIED_EVENTS = [
  'sellers.SellerApproved',
  'sellers.SellerSuspended',
  'sellers.SellerReinstated',
  'sellers.SellerClosed',
  'organizations.BuyerVerified',
  'organizations.BuyerVerificationRejected',
  'offers.StockLow',
  'orders.OrderPlaced',
  'orders.OrderAccepted',
  'orders.OrderRejected',
  'orders.OrderShipped',
  'orders.OrderDelivered',
  'orders.OrderDeliveryFailed',
  'orders.OrderCancelled',
  'orders.OrderOverdue',
  'payments.PaymentConfirmed',
  'payments.PaymentProofSubmitted',
  'payments.PaymentProofRejected',
  'payments.PaymentRefundDue',
  'payments.PaymentRefunded',
  'commission.SettlementIssued',
  'commission.SettlementOverdue',
  'commission.SettlementPaymentRecorded',
  'quotes.QuoteRequested',
  'quotes.QuoteSubmitted',
  'quotes.QuoteDeclined',
  'quotes.QuoteWithdrawn',
  'quotes.QuoteRejected',
  'quotes.QuoteCancelled',
  'claims.ClaimOpened',
  'claims.ClaimResolved',
  'claims.ClaimDisputed',
  'claims.ClaimClosed',
  'claims.ClaimWithdrawn',
] as const;

/**
 * Who a message goes to: the seller's whole team, the organization's owners, or an order's buyer
 * (the member who placed the order, while still a member, and the organization's owners).
 */
export type Audience = 'seller_team' | 'organization_owners' | 'buyer';

/** What an event asks the module to send: the template, who to, and the values the text uses. */
export interface Trigger {
  readonly templateKey: TemplateKey;
  readonly audience: Audience;
  /** The seller whose team receives it (`seller_team`), and whose name the text may use. */
  readonly sellerId?: string;
  /** The organization whose owners or buyer receive it, and whose name the text may use. */
  readonly organizationId?: string;
  /** The order it is about: the names frozen on the order and the member who placed it come from Orders. */
  readonly orderId?: string;
  /** Named per language from Catalog before rendering. */
  readonly productId?: string;
  /**
   * The member a `buyer` message goes to besides the owners, while still a member: the one who
   * asked for a quote or opened a claim. Without it, the member who placed the order.
   */
  readonly buyerUserId?: string;
  readonly values: MessageValues;
}

const SellerPayload = z.object({ sellerId: z.uuid(), name: z.string().min(1) });
const SuspendedPayload = SellerPayload.extend({ reason: z.string().nullable().optional() });
const OrganizationPayload = z.object({ organizationId: z.uuid() });
const StockLowPayload = z.object({
  sellerId: z.uuid(),
  productId: z.uuid(),
  available: z.int().min(0),
  threshold: z.int().min(0),
});

const decimal = z.string().regex(/^-?[0-9]+(\.[0-9]+)?$/);
const paymentMethod = z.enum(['cod', 'instapay']);
const OrderFacts = z.object({
  orderId: z.uuid(),
  number: z.string().min(1),
  organizationId: z.uuid(),
  sellerId: z.uuid(),
  sellerName: z.string().min(1),
});
const OrderPlacedPayload = OrderFacts.extend({
  paymentMethod,
  totalDue: decimal,
  lines: z.array(z.unknown()).min(1),
});
const OrderStepPayload = OrderFacts.extend({
  paymentMethod,
  status: z.string().min(1),
  actorKind: z.enum(['buyer', 'seller', 'staff', 'system']),
  reason: z.string().nullable(),
  totalDue: decimal,
  courierName: z.string().nullable().optional(),
  trackingNumber: z.string().nullable().optional(),
});
const OrderOverduePayload = OrderFacts.extend({ kind: z.enum(['not_accepted', 'not_shipped']) });
const PaymentFacts = z.object({
  orderId: z.uuid(),
  orderNumber: z.string().min(1),
  organizationId: z.uuid(),
  sellerId: z.uuid(),
  amount: decimal,
});
const PaymentPayload = PaymentFacts.extend({
  method: paymentMethod,
  closedReason: z.enum(['order_rejected', 'order_cancelled', 'delivery_failed']).nullable(),
  refundReference: z.string().nullable(),
});
const ProofPayload = PaymentFacts.extend({ rejectionReason: z.string().nullable() });
const StatementPayload = z.object({
  statementId: z.uuid(),
  sellerId: z.uuid(),
  sellerName: z.string().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  lineCount: z.int().min(0),
  commissionTotal: decimal,
  adjustmentsTotal: decimal,
  vatAmount: decimal,
  totalDue: decimal,
  dueDate: z.iso.date(),
  status: z.enum(['open', 'settled']),
});
const SettlementFacts = z.object({
  statementId: z.uuid(),
  sellerId: z.uuid(),
  sellerName: z.string().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  balance: decimal,
  dueDate: z.iso.date(),
  status: z.enum(['open', 'settled']),
});
const SettlementPaymentPayload = SettlementFacts.extend({
  kind: z.enum(['payment', 'reversal']),
  amount: decimal,
  reason: z.string().nullable(),
});

const QuoteFacts = z.object({
  quoteId: z.uuid(),
  requestNumber: z.string().min(1),
  organizationId: z.uuid(),
  requestedBy: z.uuid(),
  sellerId: z.uuid(),
  sellerName: z.string().min(1),
  revision: z.int().min(0),
});
const moment = z.iso.datetime({ offset: true });
const QuoteRequestedPayload = QuoteFacts.extend({ itemCount: z.int().min(1), answerBy: moment });
const QuoteSubmittedPayload = QuoteFacts.extend({ total: decimal, validUntil: moment });
const QuoteReasonPayload = QuoteFacts.extend({ reason: z.string().nullable() });
const QuoteCancelledPayload = QuoteFacts.extend({
  cancelledBecause: z.enum(['request_cancelled', 'another_quote_accepted']),
});

const ClaimFacts = z.object({
  claimId: z.uuid(),
  number: z.string().min(1),
  orderId: z.uuid(),
  orderNumber: z.string().min(1),
  organizationId: z.uuid(),
  openedBy: z.uuid(),
  sellerId: z.uuid(),
  productId: z.uuid(),
  kind: z.enum(['defective', 'expired']),
  quantity: z.int().min(1),
});
const resolution = z.enum(['refund', 'replace', 'rejected']);
const ClaimOpenedPayload = ClaimFacts.extend({ answerBy: moment });
const ClaimResolvedPayload = ClaimFacts.extend({
  resolution,
  refundAmount: decimal.nullable(),
  note: z.string().nullable(),
  disputeBy: moment,
});
const ClaimDisputedPayload = ClaimFacts.extend({ reason: z.string().min(1) });
const ClaimClosedPayload = ClaimFacts.extend({
  resolution,
  refundAmount: decimal.nullable(),
  note: z.string().nullable(),
  decidedBy: z.enum(['seller', 'staff']),
});

const SELLER_TEMPLATES: Readonly<Record<string, TemplateKey>> = {
  'sellers.SellerApproved': 'seller_approved',
  'sellers.SellerSuspended': 'seller_suspended',
  'sellers.SellerReinstated': 'seller_reinstated',
  'sellers.SellerClosed': 'seller_closed',
};

const ORGANIZATION_TEMPLATES: Readonly<Record<string, TemplateKey>> = {
  'organizations.BuyerVerified': 'buyer_verified',
  'organizations.BuyerVerificationRejected': 'buyer_verification_rejected',
};

/** The buyer's message for each step a seller or staff take; a buyer's own cancellation goes to the seller instead. */
const BUYER_STEP_TEMPLATES: Readonly<Record<string, TemplateKey>> = {
  'orders.OrderAccepted': 'order_accepted',
  'orders.OrderRejected': 'order_rejected',
  'orders.OrderShipped': 'order_shipped',
  'orders.OrderDelivered': 'order_delivered',
  'orders.OrderDeliveryFailed': 'order_delivery_failed',
  'orders.OrderCancelled': 'order_cancelled',
};

function yesNo(value: string | null | undefined): 'yes' | 'no' {
  return value === null || value === undefined || value === '' ? 'no' : 'yes';
}

const cairoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The Cairo calendar day (`yyyy-mm-dd`) of an ISO time: how messages write deadlines. */
function cairoDate(iso: string): string {
  return cairoDay.format(new Date(iso));
}

interface Event {
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

/**
 * The messages an event sends: none for an event the module subscribes to but has nothing to say
 * about (a cash payment confirmed by its delivery, the buyer's message about their own step), and
 * undefined when the event is not one the module sends for or its payload is not what it should be.
 */
export function triggersOf(event: Event): readonly Trigger[] | undefined {
  if (event.type.startsWith('orders.')) return orderTriggers(event);
  if (event.type.startsWith('payments.')) return paymentTriggers(event);
  if (event.type.startsWith('quotes.')) return quoteTriggers(event);
  if (event.type.startsWith('claims.')) return claimTriggers(event);
  const trigger = triggerOf(event);
  return trigger === undefined ? undefined : [trigger];
}

/** The one message of a seller, organization, stock or statement event. */
function triggerOf(event: Event): Trigger | undefined {
  const sellerTemplate = SELLER_TEMPLATES[event.type];
  if (sellerTemplate !== undefined) {
    const parsed =
      sellerTemplate === 'seller_suspended'
        ? SuspendedPayload.safeParse(event.payload)
        : SellerPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const values: Record<string, string | number> = { storeName: parsed.data.name };
    if (sellerTemplate === 'seller_suspended') {
      values.reason = (parsed.data as z.infer<typeof SuspendedPayload>).reason ?? '';
    }
    return {
      templateKey: sellerTemplate,
      audience: 'seller_team',
      sellerId: parsed.data.sellerId,
      values,
    };
  }
  const organizationTemplate = ORGANIZATION_TEMPLATES[event.type];
  if (organizationTemplate !== undefined) {
    const parsed = OrganizationPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    return {
      templateKey: organizationTemplate,
      audience: 'organization_owners',
      organizationId: parsed.data.organizationId,
      values: {},
    };
  }
  if (event.type === 'commission.SettlementIssued') {
    const parsed = StatementPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const statement = parsed.data;
    return {
      templateKey: 'settlement_issued',
      audience: 'seller_team',
      sellerId: statement.sellerId,
      values: {
        storeName: statement.sellerName,
        month: statement.month,
        lineCount: statement.lineCount,
        commissionTotal: statement.commissionTotal,
        adjustmentsTotal: statement.adjustmentsTotal,
        hasAdjustments: /^-?0+(\.0+)?$/.test(statement.adjustmentsTotal) ? 'no' : 'yes',
        vatAmount: statement.vatAmount,
        totalDue: statement.totalDue,
        dueDate: statement.dueDate,
        hasAmountDue: statement.status === 'open' ? 'yes' : 'no',
      },
    };
  }
  if (event.type === 'commission.SettlementOverdue') {
    const parsed = SettlementFacts.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const statement = parsed.data;
    return {
      templateKey: 'settlement_overdue',
      audience: 'seller_team',
      sellerId: statement.sellerId,
      values: {
        storeName: statement.sellerName,
        month: statement.month,
        balance: statement.balance,
        dueDate: statement.dueDate,
      },
    };
  }
  if (event.type === 'commission.SettlementPaymentRecorded') {
    const parsed = SettlementPaymentPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const payment = parsed.data;
    const facts = {
      storeName: payment.sellerName,
      month: payment.month,
      // A reversal carries a negative amount; the message names what was taken back.
      amount: payment.amount.replace(/^-/, ''),
      balance: payment.balance,
    };
    return payment.kind === 'payment'
      ? {
          templateKey: 'settlement_payment_recorded',
          audience: 'seller_team',
          sellerId: payment.sellerId,
          values: { ...facts, settled: payment.status === 'settled' ? 'yes' : 'no' },
        }
      : {
          templateKey: 'settlement_payment_reversed',
          audience: 'seller_team',
          sellerId: payment.sellerId,
          values: { ...facts, reason: payment.reason ?? '' },
        };
  }
  if (event.type === 'offers.StockLow') {
    const parsed = StockLowPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    return {
      templateKey: 'stock_low',
      audience: 'seller_team',
      sellerId: parsed.data.sellerId,
      productId: parsed.data.productId,
      values: { available: parsed.data.available, threshold: parsed.data.threshold },
    };
  }
  return undefined;
}

function orderTriggers(event: Event): readonly Trigger[] | undefined {
  if (event.type === 'orders.OrderPlaced') {
    const parsed = OrderPlacedPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const order = parsed.data;
    return [
      {
        templateKey: 'order_placed',
        audience: 'seller_team',
        sellerId: order.sellerId,
        organizationId: order.organizationId,
        orderId: order.orderId,
        values: {
          orderNumber: order.number,
          lineCount: order.lines.length,
          totalDue: order.totalDue,
          paymentMethod: order.paymentMethod,
        },
      },
    ];
  }
  if (event.type === 'orders.OrderOverdue') {
    const parsed = OrderOverduePayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const order = parsed.data;
    return [
      {
        templateKey: 'order_overdue',
        audience: 'seller_team',
        sellerId: order.sellerId,
        organizationId: order.organizationId,
        orderId: order.orderId,
        values: { orderNumber: order.number, kind: order.kind },
      },
    ];
  }
  const buyerTemplate = BUYER_STEP_TEMPLATES[event.type];
  if (buyerTemplate === undefined) return undefined;
  const parsed = OrderStepPayload.safeParse(event.payload);
  if (!parsed.success) return undefined;
  const step = parsed.data;
  const about = {
    sellerId: step.sellerId,
    organizationId: step.organizationId,
    orderId: step.orderId,
  };
  const reason = step.reason ?? '';
  if (step.actorKind === 'buyer') {
    // The buyer took the step (only a cancellation is theirs): the seller's team hears of it.
    if (event.type !== 'orders.OrderCancelled') return [];
    return [
      {
        templateKey: 'order_cancelled_by_buyer',
        audience: 'seller_team',
        ...about,
        values: { orderNumber: step.number, hasReason: yesNo(step.reason), reason },
      },
    ];
  }
  const triggers: Trigger[] = [
    {
      templateKey: buyerTemplate,
      audience: 'buyer',
      ...about,
      values: {
        orderNumber: step.number,
        storeName: step.sellerName,
        ...buyerStepValues(buyerTemplate, step),
      },
    },
  ];
  if (step.actorKind === 'staff') {
    // Staff acted for the seller: the seller's team learns what was done in its name, and why.
    triggers.push({
      templateKey: 'order_changed_by_staff',
      audience: 'seller_team',
      ...about,
      values: { orderNumber: step.number, status: step.status, reason },
    });
  }
  return triggers;
}

function buyerStepValues(
  template: TemplateKey,
  step: z.infer<typeof OrderStepPayload>,
): Record<string, string> {
  switch (template) {
    case 'order_accepted':
      return { totalDue: step.totalDue, paymentMethod: step.paymentMethod };
    case 'order_shipped':
      return {
        hasCourier: yesNo(step.courierName),
        courierName: step.courierName ?? '',
        hasTracking: yesNo(step.trackingNumber),
        trackingNumber: step.trackingNumber ?? '',
      };
    case 'order_cancelled':
      return { by: step.actorKind === 'staff' ? 'staff' : 'seller', reason: step.reason ?? '' };
    case 'order_rejected':
    case 'order_delivery_failed':
      return { reason: step.reason ?? '' };
    default:
      return {};
  }
}

function paymentTriggers(event: Event): readonly Trigger[] | undefined {
  if (
    event.type === 'payments.PaymentProofSubmitted' ||
    event.type === 'payments.PaymentProofRejected'
  ) {
    const parsed = ProofPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const proof = parsed.data;
    const about = {
      sellerId: proof.sellerId,
      organizationId: proof.organizationId,
      orderId: proof.orderId,
    };
    const values = { orderNumber: proof.orderNumber, amount: proof.amount };
    if (event.type === 'payments.PaymentProofSubmitted') {
      return [
        { templateKey: 'payment_proof_submitted', audience: 'seller_team', ...about, values },
      ];
    }
    return [
      {
        templateKey: 'payment_proof_rejected',
        audience: 'buyer',
        ...about,
        values: { ...values, reason: proof.rejectionReason ?? '' },
      },
    ];
  }
  const parsed = PaymentPayload.safeParse(event.payload);
  if (!parsed.success) return undefined;
  const payment = parsed.data;
  const about = {
    sellerId: payment.sellerId,
    organizationId: payment.organizationId,
    orderId: payment.orderId,
  };
  const values = { orderNumber: payment.orderNumber, amount: payment.amount };
  switch (event.type) {
    case 'payments.PaymentConfirmed':
      // Cash is confirmed by the delivery (whose own message goes out) or counted in by staff:
      // only an InstaPay transfer the store confirms is news for the buyer.
      return payment.method === 'instapay'
        ? [{ templateKey: 'payment_confirmed', audience: 'buyer', ...about, values }]
        : [];
    case 'payments.PaymentRefundDue':
      return [
        {
          templateKey: 'payment_refund_due',
          audience: 'seller_team',
          ...about,
          values: { ...values, closedReason: payment.closedReason ?? 'order_cancelled' },
        },
      ];
    case 'payments.PaymentRefunded':
      return [
        {
          templateKey: 'payment_refunded',
          audience: 'buyer',
          ...about,
          values: {
            ...values,
            hasReference: yesNo(payment.refundReference),
            refundReference: payment.refundReference ?? '',
          },
        },
      ];
    default:
      return undefined;
  }
}

/**
 * A request for quote: the store's team hears that it was asked and that the buyer closed its
 * quote (turned it down, closed the request or took another store's quote); the buyer (the member
 * who asked and the owners) hears that a store answered, declined or withdrew. A buyer's own step
 * sends the buyer nothing, and an accepted quote speaks through the order it became.
 */
function quoteTriggers(event: Event): readonly Trigger[] | undefined {
  switch (event.type) {
    case 'quotes.QuoteRequested': {
      const parsed = QuoteRequestedPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const quote = parsed.data;
      return [
        {
          templateKey: 'quote_requested',
          audience: 'seller_team',
          sellerId: quote.sellerId,
          organizationId: quote.organizationId,
          values: {
            requestNumber: quote.requestNumber,
            itemCount: quote.itemCount,
            answerBy: cairoDate(quote.answerBy),
          },
        },
      ];
    }
    case 'quotes.QuoteSubmitted': {
      const parsed = QuoteSubmittedPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const quote = parsed.data;
      return [
        {
          ...toBuyer(quote),
          templateKey: 'quote_submitted',
          values: {
            requestNumber: quote.requestNumber,
            storeName: quote.sellerName,
            total: quote.total,
            validUntil: cairoDate(quote.validUntil),
            revised: quote.revision > 1 ? 'yes' : 'no',
          },
        },
      ];
    }
    case 'quotes.QuoteDeclined': {
      const parsed = QuoteReasonPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const quote = parsed.data;
      return [
        {
          ...toBuyer(quote),
          templateKey: 'quote_declined',
          values: {
            requestNumber: quote.requestNumber,
            storeName: quote.sellerName,
            hasReason: yesNo(quote.reason),
            reason: quote.reason ?? '',
          },
        },
      ];
    }
    case 'quotes.QuoteWithdrawn': {
      const parsed = QuoteFacts.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const quote = parsed.data;
      return [
        {
          ...toBuyer(quote),
          templateKey: 'quote_withdrawn',
          values: { requestNumber: quote.requestNumber, storeName: quote.sellerName },
        },
      ];
    }
    case 'quotes.QuoteRejected': {
      const parsed = QuoteReasonPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const quote = parsed.data;
      return [quoteClosed(quote, 'rejected', quote.reason)];
    }
    case 'quotes.QuoteCancelled': {
      const parsed = QuoteCancelledPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      return [quoteClosed(parsed.data, parsed.data.cancelledBecause, null)];
    }
    default:
      return undefined;
  }
}

function toBuyer(quote: z.infer<typeof QuoteFacts>) {
  return {
    audience: 'buyer',
    sellerId: quote.sellerId,
    organizationId: quote.organizationId,
    buyerUserId: quote.requestedBy,
  } as const;
}

function quoteClosed(
  quote: z.infer<typeof QuoteFacts>,
  why: 'rejected' | 'request_cancelled' | 'another_quote_accepted',
  reason: string | null,
): Trigger {
  return {
    templateKey: 'quote_closed',
    audience: 'seller_team',
    sellerId: quote.sellerId,
    organizationId: quote.organizationId,
    values: {
      requestNumber: quote.requestNumber,
      why,
      hasReason: yesNo(reason),
      reason: reason ?? '',
    },
  };
}

/**
 * A claim on defective or expired packs: the store's team hears that it was opened, disputed or
 * withdrawn; the buyer (the member who opened it and the owners) hears the store's answer; both
 * hear staff's decision. An answer that stood closes the claim without a message.
 */
function claimTriggers(event: Event): readonly Trigger[] | undefined {
  switch (event.type) {
    case 'claims.ClaimOpened': {
      const parsed = ClaimOpenedPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const claim = parsed.data;
      return [
        {
          ...aboutClaim(claim, 'seller_team'),
          templateKey: 'claim_opened',
          values: {
            claimNumber: claim.number,
            orderNumber: claim.orderNumber,
            kind: claim.kind,
            quantity: claim.quantity,
            answerBy: cairoDate(claim.answerBy),
          },
        },
      ];
    }
    case 'claims.ClaimResolved': {
      const parsed = ClaimResolvedPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const claim = parsed.data;
      return [
        {
          ...aboutClaim(claim, 'buyer'),
          templateKey: 'claim_resolved',
          values: {
            claimNumber: claim.number,
            orderNumber: claim.orderNumber,
            resolution: claim.resolution,
            refundAmount: claim.refundAmount ?? '0.00',
            hasNote: yesNo(claim.note),
            note: claim.note ?? '',
            disputeBy: cairoDate(claim.disputeBy),
          },
        },
      ];
    }
    case 'claims.ClaimDisputed': {
      const parsed = ClaimDisputedPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const claim = parsed.data;
      return [
        {
          ...aboutClaim(claim, 'seller_team'),
          templateKey: 'claim_disputed',
          values: {
            claimNumber: claim.number,
            orderNumber: claim.orderNumber,
            reason: claim.reason,
          },
        },
      ];
    }
    case 'claims.ClaimClosed': {
      const parsed = ClaimClosedPayload.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const claim = parsed.data;
      if (claim.decidedBy !== 'staff') return [];
      const values = {
        claimNumber: claim.number,
        orderNumber: claim.orderNumber,
        resolution: claim.resolution,
        refundAmount: claim.refundAmount ?? '0.00',
        reason: claim.note ?? '',
      };
      return [
        { ...aboutClaim(claim, 'buyer'), templateKey: 'claim_decided', values },
        { ...aboutClaim(claim, 'seller_team'), templateKey: 'claim_decided', values },
      ];
    }
    case 'claims.ClaimWithdrawn': {
      const parsed = ClaimFacts.safeParse(event.payload);
      if (!parsed.success) return undefined;
      const claim = parsed.data;
      return [
        {
          ...aboutClaim(claim, 'seller_team'),
          templateKey: 'claim_withdrawn',
          values: { claimNumber: claim.number, orderNumber: claim.orderNumber },
        },
      ];
    }
    default:
      return undefined;
  }
}

/** Who a claim message is about: its order (whose frozen names the text uses), product and people. */
function aboutClaim(claim: z.infer<typeof ClaimFacts>, audience: Audience) {
  return {
    audience,
    sellerId: claim.sellerId,
    organizationId: claim.organizationId,
    orderId: claim.orderId,
    productId: claim.productId,
    buyerUserId: claim.openedBy,
  };
}
