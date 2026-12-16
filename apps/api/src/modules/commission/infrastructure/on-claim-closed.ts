import { Injectable, Logger } from '@nestjs/common';
import { isDecimalString, Money, Percent, PERCENT_PATTERN } from '@vet/money';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { StatementAdjustments } from '../application/statement-adjustments.js';

/** What this module reads of `claims.ClaimClosed`: the claim, the store and the answer that stands. */
const ClosedClaim = z.object({
  claimId: z.uuid(),
  number: z.string().regex(/^\d+$/),
  orderNumber: z.string().regex(/^\d+-\d+$/),
  sellerId: z.uuid(),
  sellerIsPlatform: z.boolean(),
  resolution: z.string().nullable(),
  refundAmount: z.string().refine(isDecimalString).nullable(),
  commissionPercent: z.string().regex(PERCENT_PATTERN),
});

/**
 * Credits the store the commission on a refund that stands on a closed claim (architecture doc,
 * "Monthly settlement": claims since the last statement adjust the next one). The platform's own
 * store gets no statements, and a replacement or a rejection credits nothing. The worker runs the
 * handler in one transaction with the consumer's processed_events row, and a claim is credited
 * once, so a redelivery changes nothing.
 */
@Injectable()
@Subscribes({ consumer: 'commission', events: ['claims.ClaimClosed'] })
export class OnClaimClosed implements EventHandler {
  private readonly logger = new Logger(OnClaimClosed.name);

  constructor(private readonly adjustments: StatementAdjustments) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = ClosedClaim.safeParse(event.payload);
    if (!parsed.success || parsed.data.claimId !== event.aggregateId) {
      throw new UnrecoverableError(`${event.type} ${event.id} does not carry a closed claim`);
    }
    const claim = parsed.data;
    if (claim.sellerIsPlatform || claim.resolution !== 'refund' || claim.refundAmount === null) {
      return;
    }
    const outcome = await this.adjustments.creditClaim({
      claimId: claim.claimId,
      claimNumber: claim.number,
      orderNumber: claim.orderNumber,
      sellerId: claim.sellerId,
      refundAmount: Money.of(claim.refundAmount),
      commissionPercent: Percent.of(claim.commissionPercent),
    });
    this.logger.log({ msg: 'claim refund credited', claimId: claim.claimId, outcome });
  }
}
