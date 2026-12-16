import { DomainError } from '@vet/contracts';
import type { Money, Percent } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  type Adjustment,
  claimCreditOn,
  correctionAudit,
  correctionRefusal,
} from '../domain/settlement.js';
import type {
  AdjustmentFilter,
  AdjustmentsRepository,
  EventPublisher,
  SellerLookup,
} from './ports.js';

/** A refund that stands on a closed claim, as `claims.ClaimClosed` tells it. */
export interface ClosedClaimRefund {
  readonly claimId: string;
  readonly claimNumber: string;
  readonly orderNumber: string;
  readonly sellerId: string;
  readonly refundAmount: Money;
  /** The percent the order line froze. */
  readonly commissionPercent: Percent;
}

export type ClaimCreditOutcome = 'credited' | 'already_credited' | 'nothing_to_credit';

export interface CorrectionInput {
  readonly sellerId: string;
  /** Signed: negative credits the store, positive charges it. */
  readonly amount: Money;
  readonly reason: string;
}

export interface AdjustmentPage {
  readonly items: readonly Adjustment[];
  /** The id to pass as `cursor` for the next page; null on the last one. */
  readonly nextCursor: string | null;
}

/**
 * What a statement takes besides its lines (architecture doc, "Monthly settlement": claims and
 * corrections since the last statement are attached to the next one). A refund that stands on a
 * closed claim credits the store the commission the order took on that much, at the percent the
 * line froze; staff set corrections with a reason. Both wait on no statement until the next one
 * of their seller takes them.
 */
export class StatementAdjustments {
  constructor(
    private readonly adjustments: AdjustmentsRepository,
    private readonly sellers: SellerLookup,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /**
   * Credits the commission on a claim's refund back to the store. A claim is credited once (a
   * redelivered event adds nothing), and a refund whose commission rounds to nothing, as under
   * the launch promotion, adds no row.
   */
  creditClaim(refund: ClosedClaimRefund): Promise<ClaimCreditOutcome> {
    const amount = claimCreditOn(refund.refundAmount, refund.commissionPercent);
    if (amount === undefined) return Promise.resolve('nothing_to_credit');
    return this.uow.run(async (): Promise<ClaimCreditOutcome> => {
      const added = await this.adjustments.insert({
        sellerId: refund.sellerId,
        kind: 'claim_refund',
        amount,
        reason: null,
        claim: {
          claimId: refund.claimId,
          claimNumber: refund.claimNumber,
          orderNumber: refund.orderNumber,
          refundAmount: refund.refundAmount,
          commissionPercent: refund.commissionPercent,
        },
        carriedFromStatementId: null,
        recordedBy: null,
        statementId: null,
      });
      return added === undefined ? 'already_credited' : 'credited';
    });
  }

  /**
   * A correction staff set for the seller's next statement, with their reason; audited. 422
   * `commission.invalid_amount` for zero or part of a piastre, 404 `common.not_found` for an
   * unknown seller, 409 `commission.own_store_not_billed` for the platform's own store.
   */
  async correct(input: CorrectionInput, actorUserId: string): Promise<Adjustment> {
    const refusal = correctionRefusal(input.amount);
    if (refusal !== undefined) throw new DomainError(refusal);
    const seller = await this.sellers.find(input.sellerId);
    if (seller === undefined) throw new DomainError('common.not_found');
    if (seller.isPlatform) throw new DomainError('commission.own_store_not_billed');
    return this.uow.run(async () => {
      const added = await this.adjustments.insert({
        sellerId: input.sellerId,
        kind: 'correction',
        amount: input.amount,
        reason: input.reason,
        claim: null,
        carriedFromStatementId: null,
        recordedBy: actorUserId,
        statementId: null,
      });
      if (added === undefined) throw new Error('A correction met a claim conflict');
      await this.events.publish(
        auditEvent({
          module: 'commission',
          aggregateId: added.id,
          sequenceNumber: 1,
          record: correctionAudit(added),
        }),
      );
      return added;
    });
  }

  /** Newest first. */
  async list(filter: AdjustmentFilter): Promise<AdjustmentPage> {
    const rows = await this.adjustments.list(filter);
    const items = rows.slice(0, filter.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }
}
