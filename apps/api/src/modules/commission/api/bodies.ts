import type { z } from 'zod';
import type { SellerCommissionTerms } from '../application/commission-terms.js';
import type { Agreement, CommissionRate, PromoPeriod } from '../domain/period.js';
import type {
  CommissionAgreementResponse,
  CommissionPromoPeriodResponse,
  CommissionRateResponse,
  CommissionTermsResponse,
} from './schemas.js';

export function rateBody(rate: CommissionRate): z.infer<typeof CommissionRateResponse> {
  return { commissionPercent: rate.percent.toJSON(), source: rate.source };
}

export function agreementBody(agreement: Agreement): z.infer<typeof CommissionAgreementResponse> {
  return {
    id: agreement.id,
    sellerId: agreement.sellerId,
    categoryId: agreement.categoryId,
    commissionPercent: agreement.commissionPercent.toJSON(),
    startsAt: agreement.startsAt.toISOString(),
    endsAt: agreement.endsAt?.toISOString() ?? null,
    reason: agreement.reason,
    createdAt: agreement.createdAt.toISOString(),
    createdBy: agreement.createdBy,
    endedBy: agreement.updatedBy,
  };
}

export function promoPeriodBody(
  period: PromoPeriod,
): z.infer<typeof CommissionPromoPeriodResponse> {
  return {
    id: period.id,
    sellerId: period.sellerId,
    commissionPercent: period.commissionPercent.toJSON(),
    startsAt: period.startsAt.toISOString(),
    endsAt: period.endsAt.toISOString(),
    reason: period.reason,
    createdAt: period.createdAt.toISOString(),
    createdBy: period.createdBy,
    endedBy: period.updatedBy,
  };
}

export function termsBody(terms: SellerCommissionTerms): z.infer<typeof CommissionTermsResponse> {
  return {
    agreements: terms.agreements.map(agreementBody),
    promoPeriods: terms.promoPeriods.map(promoPeriodBody),
    inEffect: rateBody(terms.inEffect),
  };
}
