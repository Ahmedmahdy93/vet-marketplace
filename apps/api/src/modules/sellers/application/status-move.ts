import { DomainError } from '@vet/contracts';
import {
  nextStatus,
  type Seller,
  type SellerCommand,
  type StatusChangeSource,
  TRANSITIONS,
} from '../domain/seller.js';
import type { SellersRepository, StatusChangesRepository } from './ports.js';
import type { SellerEvents } from './seller-events.js';
import type { SellerState } from './sellers.js';

export interface StatusMove {
  readonly command: SellerCommand;
  /** The seller's version the move starts from. */
  readonly version: number;
  /** staff, or settlement when Commission's standing moves the seller. */
  readonly source: StatusChangeSource;
  /** The staff member who decided; null for a settlement move. */
  readonly changedBy: string | null;
  /** Why, in words the seller reads; required for a suspension. */
  readonly reason: string | null;
  readonly now: Date;
}

export interface StatusMoveDeps {
  readonly sellers: SellersRepository;
  readonly changes: StatusChangesRepository;
  readonly events: SellerEvents;
}

/**
 * One status move in the caller's transaction (architecture doc, "Core tables": sellers.status
 * changes only through the commands, each writing status_changes in the same transaction): the
 * status at the version read, the history row, the command's event with the whole state (and,
 * for a suspension or a reinstatement, who moved it and why) and the audit entry. 409
 * `sellers.invalid_status_change` when the command does not apply, 409 `common.version_conflict`
 * on a stale version.
 */
export async function moveStatus(
  deps: StatusMoveDeps,
  current: Seller,
  move: StatusMove,
): Promise<SellerState> {
  const to = nextStatus(current.status, move.command);
  if (to === undefined) {
    throw new DomainError('sellers.invalid_status_change', {
      command: move.command,
      status: current.status,
    });
  }
  const updated = await deps.sellers.setStatus(
    current.id,
    current.status,
    to,
    move.version,
    move.now,
  );
  if (updated === undefined) throw new DomainError('common.version_conflict');
  await deps.changes.insert({
    sellerId: updated.id,
    fromStatus: current.status,
    toStatus: to,
    source: move.source,
    changedBy: move.changedBy,
    reason: move.reason,
  });
  const transition = TRANSITIONS[move.command];
  const deliveryZones = await deps.events.state(transition.event, updated, undefined, {
    ...(move.command === 'suspend' || move.command === 'reinstate' ? { source: move.source } : {}),
    ...(move.command === 'suspend' ? { reason: move.reason } : {}),
  });
  await deps.events.audit(updated, transition.action, {
    changedFields: ['status'],
    before: { status: current.status },
    after: { status: to, ...(move.source === 'staff' ? {} : { source: move.source }) },
  });
  return { seller: updated, deliveryZones };
}
