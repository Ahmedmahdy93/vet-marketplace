import { MoneyAmount, PercentAmount } from '@vet/contracts';
import { z } from 'zod';
import { COMMISSION_SOURCE_KINDS, MAX_REASON_LENGTH } from '../domain/period.js';
import {
  ADJUSTMENT_KINDS,
  MAX_REFERENCE_LENGTH,
  PAYMENT_KINDS,
  PAYMENT_METHODS,
} from '../domain/settlement.js';
import { MONTH_PATTERN, STATEMENT_STATUSES } from '../domain/statement.js';

export const SellerIdParam = z.uuid();
export const PeriodIdParam = z.uuid();
export const StatementIdParam = z.uuid();
export const PaymentIdParam = z.uuid();

const moment = z.iso.datetime({ offset: true });
const reason = z.string().trim().min(1).max(MAX_REASON_LENGTH).nullable();
const startsAt = moment.optional().meta({
  description: 'When the period starts: now when left out, otherwise now or a later time.',
});

export const CommissionSourceResponse = z
  .strictObject({
    kind: z.enum(COMMISSION_SOURCE_KINDS).meta({
      description:
        'promo: a promo period; agreement: an agreement for the category, a category above it or all categories; default: the platform default, when the seller has no agreement in effect.',
    }),
    id: z
      .uuid()
      .nullable()
      .meta({ description: 'The period that set the percent; null for the default.' }),
  })
  .meta({ id: 'CommissionSource' });

export const CommissionRateResponse = z
  .strictObject({
    commissionPercent: PercentAmount,
    source: CommissionSourceResponse,
  })
  .meta({ id: 'CommissionRate' });

const periodFields = {
  id: z.uuid(),
  sellerId: z.uuid(),
  commissionPercent: PercentAmount,
  startsAt: moment,
  reason: z.string().nullable(),
  createdAt: moment,
  createdBy: z.uuid().nullable().meta({
    description: 'The admin who added it; null when approving the seller added it.',
  }),
  endedBy: z.uuid().nullable().meta({ description: 'The admin who ended it before its time.' }),
};

export const CommissionAgreementResponse = z
  .strictObject({
    ...periodFields,
    categoryId: z.uuid().nullable().meta({
      description: 'The category it covers, with the categories under it; null for all categories.',
    }),
    endsAt: moment.nullable().meta({
      description:
        'null while open-ended. Equal to startsAt when the agreement was withdrawn before it applied.',
    }),
  })
  .meta({ id: 'CommissionAgreement' });

export const CommissionPromoPeriodResponse = z
  .strictObject({
    ...periodFields,
    endsAt: moment.meta({
      description: 'Equal to startsAt when the promo was withdrawn before it applied.',
    }),
  })
  .meta({ id: 'CommissionPromoPeriod' });

export const CommissionTermsResponse = z
  .strictObject({
    agreements: z.array(CommissionAgreementResponse).meta({ description: 'Latest start first.' }),
    promoPeriods: z
      .array(CommissionPromoPeriodResponse)
      .meta({ description: 'Latest start first.' }),
    inEffect: CommissionRateResponse.meta({
      description: 'The percent now for a product with no category agreement.',
    }),
  })
  .meta({ id: 'CommissionTerms' });

export const SetAgreementRequest = z.strictObject({
  categoryId: z.uuid().nullable().default(null).meta({
    description: 'A live product category; null or left out for all categories.',
  }),
  commissionPercent: PercentAmount,
  startsAt,
  reason: reason.default(null),
});

export const AddPromoPeriodRequest = z.strictObject({
  commissionPercent: PercentAmount.default('0.00'),
  startsAt,
  endsAt: moment.meta({ description: 'When the promo ends; after it starts.' }),
  reason: reason.default(null),
});

const month = z
  .string()
  .regex(MONTH_PATTERN)
  .meta({ description: 'A Cairo calendar month, yyyy-mm.', examples: ['2027-01'] });

const cursor = z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' });
const limit = z.coerce.number().int().min(1).max(200).default(50);

const statementListFields = {
  month: month.optional(),
  status: z.enum(STATEMENT_STATUSES).optional(),
  overdue: z.stringbool().optional().meta({
    description:
      'true: only statements overdue now (open past the due date and the grace days); false: only the others.',
  }),
  cursor,
  limit,
};

export const SellerStatementListQuery = z.strictObject(statementListFields);

export const StaffStatementListQuery = z.strictObject({
  ...statementListFields,
  sellerId: z.uuid().optional(),
});

const statementFields = {
  id: z.uuid(),
  sellerId: z.uuid(),
  sellerName: z.string().meta({ description: 'The store name when the statement was issued.' }),
  month,
  lineCount: z.int().min(0),
  salesTotal: MoneyAmount.meta({ description: 'What the store sold on these lines.' }),
  commissionTotal: MoneyAmount.meta({
    description: "The lines' commission as each order stored it, summed without rounding again.",
  }),
  adjustmentsTotal: MoneyAmount.meta({
    description:
      "Signed: claim refunds' commission credited back and credit carried in (negative), staff corrections (either sign), and credit carried out to the next statement when the credits passed the commission (positive).",
  }),
  vatPercent: PercentAmount.nullable().meta({
    description:
      'The standard VAT rate of the issue day, charged on the commission and adjustments; null when no rate was on record, and the VAT is then zero.',
  }),
  vatAmount: MoneyAmount,
  totalDue: MoneyAmount.meta({
    description: 'Commission, adjustments and VAT: what the store pays; never below zero.',
  }),
  dueDate: z.iso.date().meta({ description: 'The Cairo day by which the store pays.' }),
  status: z.enum(STATEMENT_STATUSES).meta({
    description: 'open: money is due; settled: nothing is, or the payments cover it.',
  }),
  issuedAt: moment,
  version: z.int().min(1).meta({
    description: 'Send it back with a payment or a reversal; grows with each.',
  }),
  paidTotal: MoneyAmount.meta({
    description: 'The payments recorded against it, less their reversals.',
  }),
  balance: MoneyAmount.meta({ description: 'What is still due: total due less the paid total.' }),
  overdue: z.boolean().meta({
    description: 'Unpaid after the due date and the grace days: the store is suspended for it.',
  }),
  overdueAt: moment.nullable().meta({
    description: 'When it was found overdue; kept once it is paid.',
  }),
};

export const StatementResponse = z
  .strictObject(statementFields)
  .meta({ id: 'SettlementStatement' });

export const StatementLineResponse = z
  .strictObject({
    orderLineId: z.uuid(),
    orderId: z.uuid(),
    orderNumber: z.string(),
    productId: z.uuid(),
    quantity: z.int().min(1),
    unitPrice: MoneyAmount.meta({ description: 'The price charged per pack.' }),
    lineTotal: MoneyAmount,
    commissionPercent: PercentAmount,
    commissionAmount: MoneyAmount.meta({
      description:
        'The commission on the line total, rounded to the piastre when the order was placed.',
    }),
    commissionSource: CommissionSourceResponse,
    deliveredAt: moment,
    closedAt: moment.meta({
      description:
        "When the order closed, its claim window over: the statement of that month bills it, or the next one when it arrived after that month's statement.",
    }),
  })
  .meta({ id: 'SettlementStatementLine' });

export const ClaimCreditResponse = z
  .strictObject({
    claimId: z.uuid(),
    claimNumber: z.string(),
    orderNumber: z.string(),
    refundAmount: MoneyAmount.meta({ description: 'What the store refunded the buyer.' }),
    commissionPercent: PercentAmount.meta({
      description: 'The percent the order line froze, credited back on the refund.',
    }),
  })
  .meta({ id: 'StatementClaimCredit' });

export const AdjustmentResponse = z
  .strictObject({
    id: z.uuid(),
    sellerId: z.uuid(),
    kind: z.enum(ADJUSTMENT_KINDS).meta({
      description:
        "claim_refund: the commission on a closed claim's refund, credited back; correction: an amount staff set with their reason; carried_credit: credit a statement could not use, carried out of it (positive) and into the next one (negative).",
    }),
    amount: MoneyAmount.meta({
      description: 'Signed, whole piastres: a credit to the store is negative.',
    }),
    reason: z.string().nullable().meta({ description: "Staff's words for a correction." }),
    claim: ClaimCreditResponse.nullable(),
    carriedFromStatementId: z.uuid().nullable().meta({
      description: 'For credit carried in: the statement it was carried out of.',
    }),
    recordedBy: z.uuid().nullable().optional().meta({
      description:
        'Staff only: the admin who set a correction (names from GET /v1/admin/users); null for the system.',
    }),
    recordedAt: moment.meta({
      description: "The statement of this month, or the seller's next one, takes it.",
    }),
    statementId: z.uuid().nullable().meta({ description: 'null while it waits for a statement.' }),
  })
  .meta({ id: 'StatementAdjustment' });

export const SettlementPaymentResponse = z
  .strictObject({
    id: z.uuid(),
    statementId: z.uuid(),
    kind: z.enum(PAYMENT_KINDS).meta({
      description: 'payment: money the store paid; reversal: takes back a payment typed wrong.',
    }),
    amount: MoneyAmount.meta({ description: 'A payment is positive, a reversal negative.' }),
    method: z.enum(PAYMENT_METHODS).nullable().meta({ description: 'null for a reversal.' }),
    reference: z.string().nullable(),
    receivedOn: z.iso.date().nullable().meta({
      description: 'The Cairo day the money arrived; null for a reversal.',
    }),
    reversesPaymentId: z.uuid().nullable().meta({
      description: 'The payment a reversal takes back.',
    }),
    reversedBy: z.uuid().nullable().meta({
      description: 'The reversal that took this payment back; null while it stands.',
    }),
    reason: z.string().nullable().meta({ description: 'Why a reversal was needed.' }),
    recordedBy: z.uuid().optional().meta({
      description: 'Staff only: the admin who recorded it (names from GET /v1/admin/users).',
    }),
    createdAt: moment,
  })
  .meta({ id: 'SettlementPayment' });

export const StatementDetailResponse = z
  .strictObject({
    ...statementFields,
    lines: z.array(StatementLineResponse).meta({ description: 'Oldest closing first.' }),
    adjustments: z.array(AdjustmentResponse).meta({
      description: 'The claim credits, corrections and carried credit it took, oldest first.',
    }),
    payments: z.array(SettlementPaymentResponse).meta({
      description: 'Payments and reversals recorded against it, oldest first.',
    }),
  })
  .meta({ id: 'SettlementStatementDetail' });

export const StatementPageResponse = z
  .strictObject({
    items: z.array(StatementResponse),
    nextCursor: z.uuid().nullable(),
  })
  .meta({ id: 'SettlementStatementPage' });

export const StatementRunRequest = z.strictObject({
  month: month.meta({ description: 'A month that has ended in Cairo.' }),
});

export const StatementRunResponse = z
  .strictObject({
    month,
    sellers: z.int().min(0).meta({
      description:
        'The sellers queued: those with order lines, claim credits or corrections waiting for a statement.',
    }),
  })
  .meta({ id: 'SettlementRunQueued' });

const adjustmentListFields = {
  kind: z.enum(ADJUSTMENT_KINDS).optional(),
  waiting: z.stringbool().optional().meta({
    description: 'true: only those waiting for a statement; false: only those on one.',
  }),
  cursor,
  limit,
};

export const SellerAdjustmentListQuery = z.strictObject(adjustmentListFields);

export const StaffAdjustmentListQuery = z.strictObject({
  ...adjustmentListFields,
  sellerId: z.uuid().optional(),
});

export const AdjustmentPageResponse = z
  .strictObject({
    items: z.array(AdjustmentResponse),
    nextCursor: z.uuid().nullable(),
  })
  .meta({ id: 'StatementAdjustmentPage' });

export const CorrectionRequest = z.strictObject({
  sellerId: z.uuid(),
  amount: MoneyAmount.meta({
    description:
      "Signed, whole piastres, not zero: negative credits the store, positive charges it. The seller's next statement takes it.",
  }),
  reason: z.string().trim().min(1).max(MAX_REASON_LENGTH).meta({
    description: 'Why, in words the store reads on its statement.',
  }),
});

export const PaymentRequest = z.strictObject({
  version: z.int().min(1).meta({ description: "The statement's version as read." }),
  amount: MoneyAmount.meta({
    description: 'Above zero, whole piastres, at most the balance.',
  }),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().min(1).max(MAX_REFERENCE_LENGTH).nullable().default(null).meta({
    description: "The transfer's number or the receipt's, when there is one.",
  }),
  receivedOn: z.iso
    .date()
    .meta({ description: 'The Cairo day the money arrived: today or earlier.' }),
});

export const ReversalRequest = z.strictObject({
  version: z.int().min(1).meta({ description: "The statement's version as read." }),
  reason: z.string().trim().min(1).max(MAX_REASON_LENGTH),
});
