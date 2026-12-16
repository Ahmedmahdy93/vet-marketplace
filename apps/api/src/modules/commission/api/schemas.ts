import { MoneyAmount, PercentAmount } from '@vet/contracts';
import { z } from 'zod';
import { COMMISSION_SOURCE_KINDS, MAX_REASON_LENGTH } from '../domain/period.js';
import { MONTH_PATTERN, STATEMENT_STATUSES } from '../domain/statement.js';

export const SellerIdParam = z.uuid();
export const PeriodIdParam = z.uuid();
export const StatementIdParam = z.uuid();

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

const statementListFields = {
  month: month.optional(),
  status: z.enum(STATEMENT_STATUSES).optional(),
  cursor: z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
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
    description: 'Claims and corrections; zero until they exist.',
  }),
  vatPercent: PercentAmount.nullable().meta({
    description:
      'The standard VAT rate of the issue day, charged on the commission; null when no rate was on record, and the VAT is then zero.',
  }),
  vatAmount: MoneyAmount,
  totalDue: MoneyAmount.meta({
    description: 'Commission, adjustments and VAT: what the store pays.',
  }),
  dueDate: z.iso.date().meta({ description: 'The Cairo day by which the store pays.' }),
  status: z.enum(STATEMENT_STATUSES).meta({
    description: 'open: money is due; settled: nothing is.',
  }),
  issuedAt: moment,
  version: z.int().min(1),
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

export const StatementDetailResponse = z
  .strictObject({
    ...statementFields,
    lines: z.array(StatementLineResponse).meta({ description: 'Oldest closing first.' }),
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
      description: 'The sellers queued: those with order lines waiting for a statement.',
    }),
  })
  .meta({ id: 'SettlementRunQueued' });
