import {
  type ArchivedEvent,
  ProjectionNotReadyError,
  projectionOf,
} from '../domain/event-facts.js';
import type { FactsRepository } from './ports.js';

/**
 * What each archived event changes in the facts and read copies (architecture doc, "Analytics").
 * Applying an event twice changes nothing more: facts are inserted once, a step's time fills only
 * when empty, and statuses and copied names follow the sequence rule, so a replay is always safe.
 * A step of an order, claim or statement Analytics has not seen start throws
 * ProjectionNotReadyError, and the projector tries it again later.
 */
export class Projections {
  constructor(private readonly facts: FactsRepository) {}

  async apply(event: ArchivedEvent): Promise<void> {
    const projection = projectionOf(event);
    const sequence = event.sequenceNumber;
    switch (projection.kind) {
      case 'order_placed':
        await this.facts.insertOrder(projection.order, sequence);
        return;
      case 'order_step':
        if (!(await this.facts.applyOrderStep(projection.step, sequence))) {
          throw new ProjectionNotReadyError(
            `Order ${projection.step.orderId} is not projected yet`,
          );
        }
        return;
      case 'claim_opened':
        await this.facts.insertClaim(projection.claim, event.occurredAt, sequence);
        return;
      case 'claim_step': {
        const at =
          projection.step === 'closed'
            ? (projection.claim.closedAt ?? event.occurredAt)
            : event.occurredAt;
        if (!(await this.facts.applyClaimStep(projection.step, projection.claim, at, sequence))) {
          throw new ProjectionNotReadyError(
            `Claim ${projection.claim.claimId} is not projected yet`,
          );
        }
        return;
      }
      case 'statement_issued':
        await this.facts.insertStatement(projection.statement, sequence);
        return;
      case 'statement_changed':
        if (!(await this.facts.applyStatementChange(projection.change, sequence))) {
          throw new ProjectionNotReadyError(
            `Statement ${projection.change.statementId} is not projected yet`,
          );
        }
        return;
      case 'seller':
        await this.facts.upsertSeller(projection.seller, sequence);
        return;
      case 'product':
        await this.facts.upsertProduct(projection.product, sequence);
        return;
      case 'category':
        await this.facts.upsertCategory(projection.category, sequence);
        return;
      case 'none':
        return;
    }
  }
}
