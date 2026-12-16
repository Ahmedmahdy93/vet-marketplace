import { PercentAmount } from '@vet/contracts';
import { z } from 'zod';
import { COMMISSION_SOURCE_KINDS, MAX_REASON_LENGTH } from '../domain/period.js';

export const SellerIdParam = z.uuid();
export const PeriodIdParam = z.uuid();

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
