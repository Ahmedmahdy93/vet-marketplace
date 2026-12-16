import type { z } from 'zod';
import type { SellerCommissionTerms } from '../application/commission-terms.js';
import type { StatementPage, StatementView } from '../application/statement-reads.js';
import type { Agreement, CommissionRate, PromoPeriod } from '../domain/period.js';
import type { Statement, StatementLine } from '../domain/statement.js';
import type {
  CommissionAgreementResponse,
  CommissionPromoPeriodResponse,
  CommissionRateResponse,
  CommissionTermsResponse,
  StatementDetailResponse,
  StatementLineResponse,
  StatementPageResponse,
  StatementResponse,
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

export function statementBody(statement: Statement): z.infer<typeof StatementResponse> {
  return {
    id: statement.id,
    sellerId: statement.sellerId,
    sellerName: statement.sellerName,
    month: statement.month,
    lineCount: statement.lineCount,
    salesTotal: statement.salesTotal.toJSON(),
    commissionTotal: statement.commissionTotal.toJSON(),
    adjustmentsTotal: statement.adjustmentsTotal.toJSON(),
    vatPercent: statement.vatPercent?.toJSON() ?? null,
    vatAmount: statement.vatAmount.toJSON(),
    totalDue: statement.totalDue.toJSON(),
    dueDate: statement.dueDate,
    status: statement.status,
    issuedAt: statement.issuedAt.toISOString(),
    version: statement.version,
  };
}

export function statementLineBody(line: StatementLine): z.infer<typeof StatementLineResponse> {
  return {
    orderLineId: line.orderLineId,
    orderId: line.orderId,
    orderNumber: line.orderNumber,
    productId: line.productId,
    quantity: line.quantity,
    unitPrice: line.unitPrice.toJSON(),
    lineTotal: line.lineTotal.toJSON(),
    commissionPercent: line.commissionPercent.toJSON(),
    commissionAmount: line.commissionAmount.toJSON(),
    commissionSource: line.commissionSource,
    deliveredAt: line.deliveredAt.toISOString(),
    closedAt: line.closedAt.toISOString(),
  };
}

export function statementDetailBody(view: StatementView): z.infer<typeof StatementDetailResponse> {
  return { ...statementBody(view.statement), lines: view.lines.map(statementLineBody) };
}

export function statementPageBody(page: StatementPage): z.infer<typeof StatementPageResponse> {
  return { items: page.items.map(statementBody), nextCursor: page.nextCursor };
}
