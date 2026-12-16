import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { settlementSuspensionReason } from '../domain/seller.js';
import type {
  SellersRepository,
  SettlementStandingsRepository,
  StatusChangesRepository,
} from './ports.js';
import type { SellerEvents } from './seller-events.js';
import { moveStatus } from './status-move.js';

/** A seller's settlement standing as Commission publishes it with each statement event. */
export interface StandingUpdate {
  readonly sellerId: string;
  /** How many of the seller's statements are overdue now. */
  readonly overdueCount: number;
  /** The standing's version in Commission: only a newer one applies. */
  readonly sequence: number;
  /** The month of the statement the event is about, `yyyy-mm`: the suspension's reason names it. */
  readonly month: string;
}

/**
 * stale: an older standing than the one held, ignored; kept: nothing to move; unknown_seller: no
 * such seller here.
 */
export type StandingOutcome = 'stale' | 'kept' | 'suspended' | 'reinstated' | 'unknown_seller';

/**
 * Suspending a store that stops paying (architecture doc, "Monthly settlement": an unpaid store
 * past its due date and the grace days is suspended with source settlement, and reinstated after
 * each payment once none of its statements is overdue). The module keeps a copy of the standing
 * Commission publishes and moves the store only when the standing changes: a new overdue
 * statement suspends an active store, and a standing with none left reinstates a store whose
 * latest suspension was the settlement's. A staff decision in between (reinstating a store that
 * promised to pay, or suspending it for another reason) stands until the next change.
 */
export class SettlementStandings {
  constructor(
    private readonly sellers: SellersRepository,
    private readonly changes: StatusChangesRepository,
    private readonly standings: SettlementStandingsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: SellerEvents,
  ) {}

  apply(update: StandingUpdate, now: Date = new Date()): Promise<StandingOutcome> {
    return this.uow.run(async (): Promise<StandingOutcome> => {
      if ((await this.sellers.findById(update.sellerId)) === undefined) return 'unknown_seller';
      const before = await this.standings.save(
        update.sellerId,
        update.overdueCount,
        update.sequence,
      );
      if (before === undefined) return 'stale';
      // Read under the standing's lock, so another standing's move before it is seen.
      const seller = await this.sellers.findById(update.sellerId);
      if (seller === undefined) return 'unknown_seller';
      const deps = { sellers: this.sellers, changes: this.changes, events: this.events };
      if (update.overdueCount > before && seller.status === 'active') {
        await moveStatus(deps, seller, {
          command: 'suspend',
          version: seller.version,
          source: 'settlement',
          changedBy: null,
          reason: settlementSuspensionReason(update.month),
          now,
        });
        return 'suspended';
      }
      if (update.overdueCount === 0 && seller.status === 'suspended') {
        const latest = await this.changes.latest(seller.id);
        if (latest?.source !== 'settlement' || latest.toStatus !== 'suspended') return 'kept';
        await moveStatus(deps, seller, {
          command: 'reinstate',
          version: seller.version,
          source: 'settlement',
          changedBy: null,
          reason: null,
          now,
        });
        return 'reinstated';
      }
      return 'kept';
    });
  }
}
