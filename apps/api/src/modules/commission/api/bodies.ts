import type { z } from 'zod';
import type { SellerCommissionTerms } from '../application/commission-terms.js';
import type { AdjustmentPage } from '../application/statement-adjustments.js';
import type { StatementPage, StatementView } from '../application/statement-reads.js';
import type { Agreement, CommissionRate, PromoPeriod } from '../domain/period.js';
import { type Adjustment, isOverdue, type SettlementPayment } from '../domain/settlement.js';
import type { Statement, StatementLine } from '../domain/statement.js';
import type {
  AdjustmentPageResponse,
  AdjustmentResponse,
  CommissionAgreementResponse,
  CommissionPromoPeriodResponse,
  CommissionRateResponse,
  CommissionTermsResponse,
  SettlementPaymentResponse,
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
    paidTotal: statement.paidTotal.toJSON(),
    balance: statement.balance.toJSON(),
    overdue: isOverdue(statement),
    overdueAt: statement.overdueAt?.toISOString() ?? null,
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

/** Who reads: staff see which admin recorded a step; a store's team does not. */
export type Audience = 'seller' | 'staff';

export function adjustmentBody(
  adjustment: Adjustment,
  audience: Audience,
): z.infer<typeof AdjustmentResponse> {
  return {
    id: adjustment.id,
    sellerId: adjustment.sellerId,
    kind: adjustment.kind,
    amount: adjustment.amount.toJSON(),
    reason: adjustment.reason,
    claim:
      adjustment.claim === null
        ? null
        : {
            claimId: adjustment.claim.claimId,
            claimNumber: adjustment.claim.claimNumber,
            orderNumber: adjustment.claim.orderNumber,
            refundAmount: adjustment.claim.refundAmount.toJSON(),
            commissionPercent: adjustment.claim.commissionPercent.toJSON(),
          },
    carriedFromStatementId: adjustment.carriedFromStatementId,
    ...(audience === 'staff' ? { recordedBy: adjustment.recordedBy } : {}),
    recordedAt: adjustment.recordedAt.toISOString(),
    statementId: adjustment.statementId,
  };
}

export function adjustmentPageBody(
  page: AdjustmentPage,
  audience: Audience,
): z.infer<typeof AdjustmentPageResponse> {
  return {
    items: page.items.map((adjustment) => adjustmentBody(adjustment, audience)),
    nextCursor: page.nextCursor,
  };
}

function paymentBody(
  payment: SettlementPayment,
  reversedBy: string | null,
  audience: Audience,
): z.infer<typeof SettlementPaymentResponse> {
  return {
    id: payment.id,
    statementId: payment.statementId,
    kind: payment.kind,
    amount: payment.amount.toJSON(),
    method: payment.method,
    reference: payment.reference,
    receivedOn: payment.receivedOn,
    reversesPaymentId: payment.reversesPaymentId,
    reversedBy,
    reason: payment.reason,
    ...(audience === 'staff' ? { recordedBy: payment.recordedBy } : {}),
    createdAt: payment.createdAt.toISOString(),
  };
}

export function statementDetailBody(
  view: StatementView,
  audience: Audience,
): z.infer<typeof StatementDetailResponse> {
  const reversals = new Map(
    view.payments.flatMap((payment) =>
      payment.reversesPaymentId === null ? [] : [[payment.reversesPaymentId, payment.id] as const],
    ),
  );
  return {
    ...statementBody(view.statement),
    lines: view.lines.map(statementLineBody),
    adjustments: view.adjustments.map((adjustment) => adjustmentBody(adjustment, audience)),
    payments: view.payments.map((payment) =>
      paymentBody(payment, reversals.get(payment.id) ?? null, audience),
    ),
  };
}

export function statementPageBody(page: StatementPage): z.infer<typeof StatementPageResponse> {
  return { items: page.items.map(statementBody), nextCursor: page.nextCursor };
}
