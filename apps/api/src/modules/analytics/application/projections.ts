import {
  type ArchivedEvent,
  ProjectionNotReadyError,
  projectionOf,
} from '../domain/event-facts.js';
import {
  checkoutCompletedProperties,
  quoteAcceptedProperties,
  userRegisteredProperties,
} from '../domain/sink.js';
import type { BrowsingRepository, FactsRepository, SinkRepository } from './ports.js';

/**
 * What each archived event changes in the facts and read copies (architecture doc, "Analytics").
 * Applying an event twice changes nothing more: facts are inserted once, a step's time fills only
 * when empty, and statuses and copied names follow the sequence rule, so a replay is always safe.
 * A step of an order, claim or statement Analytics has not seen start, and a statement billing
 * order lines it has not seen yet, throw ProjectionNotReadyError, and the projector tries it
 * again later.
 *
 * Registration, checkout and quote events also queue PostHog's server events (one row per domain
 * event, inserted once), a registration keeps the person's first touch and a new organization
 * takes its owner's (waiting for the owner's registration when it comes later); an erasure deletes
 * the person's first touch, takes it out of the archived registration, skips their events still
 * waiting and queues the deletion of their PostHog person, and whatever of the person comes after
 * it is neither kept nor sent.
 */
export class Projections {
  constructor(
    private readonly facts: FactsRepository,
    private readonly browsing: BrowsingRepository,
    private readonly sink: SinkRepository,
  ) {}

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
        if (!(await this.facts.insertStatement(projection.statement, sequence))) {
          throw new ProjectionNotReadyError(
            `Statement ${projection.statement.statementId} bills order lines not projected yet`,
          );
        }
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
      case 'user_registered': {
        const { user } = projection;
        const registration = await this.browsing.noteRegistered(user.userId, event.occurredAt);
        if (registration.erasedAt === null) {
          if (user.firstTouch !== null) {
            await this.browsing.insertUserFirstTouch(
              user.userId,
              user.firstTouch,
              event.occurredAt,
            );
          }
        } else {
          // Erased before this registration was projected: nothing of it is kept.
          await this.browsing.stripFirstTouch(user.userId);
        }
        await this.browsing.settleWaitsOf(user.userId);
        // Kept as skipped for a person already erased.
        await this.sink.queueCapture({
          eventId: event.eventId,
          event: 'user_registered',
          distinctId: user.userId,
          properties: userRegisteredProperties(user),
          occurredAt: event.occurredAt,
        });
        return;
      }
      case 'user_erased':
        await this.browsing.noteErased(projection.userId, event.occurredAt);
        await this.browsing.deleteUserFirstTouch(projection.userId);
        await this.browsing.settleWaitsOf(projection.userId);
        await this.browsing.stripFirstTouch(projection.userId);
        await this.sink.skipPendingOf(projection.userId, 'erased');
        await this.sink.queueDeletion({
          eventId: event.eventId,
          distinctId: projection.userId,
          occurredAt: event.occurredAt,
        });
        return;
      case 'organization_created': {
        const copied = await this.browsing.copyFirstTouchToOrganization(
          projection.organizationId,
          projection.ownerUserId,
          event.occurredAt,
        );
        // The owner's registration is not projected yet: the organization waits for it.
        if (!copied && (await this.browsing.registrationOf(projection.ownerUserId)) === undefined) {
          await this.browsing.waitForOwner(
            projection.organizationId,
            projection.ownerUserId,
            event.occurredAt,
          );
        }
        return;
      }
      case 'checkout_completed':
        // A checkout always has a buyer; a system-made one would have nobody to send it for.
        if (projection.actorUserId === null) return;
        await this.sink.queueCapture({
          eventId: event.eventId,
          event: 'checkout_completed',
          distinctId: projection.actorUserId,
          properties: checkoutCompletedProperties(projection.checkout),
          occurredAt: event.occurredAt,
        });
        return;
      case 'quote_accepted':
        if (projection.actorUserId === null) return;
        await this.sink.queueCapture({
          eventId: event.eventId,
          event: 'quote_accepted',
          distinctId: projection.actorUserId,
          properties: quoteAcceptedProperties(projection.quote),
          occurredAt: event.occurredAt,
        });
        return;
      case 'none':
        return;
    }
  }
}
