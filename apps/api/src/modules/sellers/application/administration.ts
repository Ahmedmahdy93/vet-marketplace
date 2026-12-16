import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  nextStatus,
  type Seller,
  type SellerCommand,
  type StatusChange,
  TRANSITIONS,
} from '../domain/seller.js';
import type {
  DeliveryZonesRepository,
  SellerFilter,
  SellersRepository,
  StatusChangesRepository,
} from './ports.js';
import type { SellerEvents } from './seller-events.js';
import type { SellerState } from './sellers.js';

export interface SellerCommandInput {
  /** The version the client read. */
  readonly version: number;
  /** Required for a suspension; the seller reads it. */
  readonly reason?: string | undefined;
}

export interface SellerPage {
  readonly sellers: readonly SellerState[];
  /** The cursor of the next page, or null on the last one. */
  readonly nextCursor: string | null;
}

/**
 * The staff side of sellers (architecture doc, "Core tables": sellers.status changes only
 * through the approve, suspend, reinstate and close commands, each writing status_changes in the
 * same transaction). Staff also set the score that ranks a seller's offers after stock and price.
 */
export class SellerAdministration {
  constructor(
    private readonly sellers: SellersRepository,
    private readonly zones: DeliveryZonesRepository,
    private readonly changes: StatusChangesRepository,
    private readonly uow: UnitOfWork,
    private readonly events: SellerEvents,
  ) {}

  /** Newest first, with the zones of each. */
  async list(filter: SellerFilter): Promise<SellerPage> {
    const rows = await this.sellers.list(filter);
    const page = rows.slice(0, filter.limit);
    const zones = await this.zones.listForSellers(page.map((seller) => seller.id));
    return {
      sellers: page.map((seller) => ({ seller, deliveryZones: zones.get(seller.id) ?? [] })),
      nextCursor: rows.length > filter.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** 404 `common.not_found` for an unknown seller. */
  async get(sellerId: string): Promise<Seller> {
    const seller = await this.sellers.findById(sellerId);
    if (seller === undefined) throw new DomainError('common.not_found');
    return seller;
  }

  async state(sellerId: string): Promise<SellerState> {
    const seller = await this.get(sellerId);
    return { seller, deliveryZones: await this.zones.list(seller.id) };
  }

  async listStatusChanges(sellerId: string): Promise<readonly StatusChange[]> {
    await this.get(sellerId);
    return this.changes.list(sellerId);
  }

  /**
   * Approve, suspend, reinstate or close. 409 `sellers.invalid_status_change` when the command
   * does not apply to the seller's status, 422 `sellers.suspension_needs_reason` for a suspension
   * without a reason, 409 `common.version_conflict` on a stale version. Publishes the command's
   * event (SellerApproved, SellerSuspended, SellerReinstated, SellerClosed) and an audit entry.
   */
  async command(
    principal: Principal,
    sellerId: string,
    command: SellerCommand,
    input: SellerCommandInput,
    now: Date = new Date(),
  ): Promise<SellerState> {
    const reason = input.reason?.trim() ?? '';
    if (command === 'suspend' && reason === '') {
      throw new DomainError('sellers.suspension_needs_reason');
    }
    return this.uow.run(async () => {
      const current = await this.get(sellerId);
      const to = nextStatus(current.status, command);
      if (to === undefined) {
        throw new DomainError('sellers.invalid_status_change', { command, status: current.status });
      }
      const updated = await this.sellers.setStatus(
        current.id,
        current.status,
        to,
        input.version,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      await this.changes.insert({
        sellerId: updated.id,
        fromStatus: current.status,
        toStatus: to,
        source: 'staff',
        changedBy: principal.userId,
        reason: reason === '' ? null : reason,
      });
      const transition = TRANSITIONS[command];
      const deliveryZones = await this.events.state(
        transition.event,
        updated,
        undefined,
        command === 'suspend' ? { reason } : {},
      );
      await this.events.audit(updated, transition.action, {
        changedFields: ['status'],
        before: { status: current.status },
        after: { status: to },
      });
      return { seller: updated, deliveryZones };
    });
  }

  /** The staff-set score, 0 to 100 (the route checks the range). 409 `sellers.seller_closed` once closed. */
  async setScore(
    sellerId: string,
    score: number,
    version: number,
    now: Date = new Date(),
  ): Promise<SellerState> {
    return this.uow.run(async () => {
      const current = await this.get(sellerId);
      if (current.status === 'closed') throw new DomainError('sellers.seller_closed');
      const updated = await this.sellers.setScore(current.id, score, version, now);
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const deliveryZones = await this.events.state('sellers.SellerUpdated', updated);
      await this.events.audit(updated, 'seller.scored', {
        changedFields: ['score'],
        before: { score: current.score },
        after: { score },
      });
      return { seller: updated, deliveryZones };
    });
  }
}
