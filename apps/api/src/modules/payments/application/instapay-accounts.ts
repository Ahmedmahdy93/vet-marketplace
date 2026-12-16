import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  type InstapayAccount,
  instapayAccountAudit,
  normalizeInstapayAddress,
} from '../domain/payment.js';
import type { EventPublisher, InstapayAccountsRepository, SellerSource } from './ports.js';

export interface InstapayAccountInput {
  /** The address buyers transfer to; null turns InstaPay off for the seller. */
  readonly address: string | null;
  /** The version read, 0 when the seller never had an InstaPay account. */
  readonly version: number;
}

/**
 * Where a seller takes InstaPay (spec, "Payments": the buyer transfers to the seller, or to the
 * platform for its own store): set by the store's owners or by admins, one address per seller.
 * Orders keep the address they were placed with, so a change redirects only later orders. Every
 * change is audited with the address masked.
 */
export class InstapayAccounts {
  constructor(
    private readonly accounts: InstapayAccountsRepository,
    private readonly sellers: SellerSource,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** The seller's account; 404 for an unknown seller. */
  async read(sellerId: string): Promise<InstapayAccount | undefined> {
    await this.requireSeller(sellerId);
    return this.accounts.find(sellerId);
  }

  /**
   * Sets or turns off the seller's address at the version read (409 `common.version_conflict`
   * when another change came first); 422 `payments.invalid_instapay_address` for an address that
   * is neither name@instapay nor an Egyptian mobile number. Answers the account, undefined when
   * the seller never had one and still has none.
   */
  async set(
    sellerId: string,
    input: InstapayAccountInput,
    userId: string,
  ): Promise<InstapayAccount | undefined> {
    const address = input.address === null ? null : normalizeInstapayAddress(input.address);
    if (address === undefined) {
      throw new DomainError('payments.invalid_instapay_address', {}, [
        { pointer: '/address', code: 'payments.invalid_instapay_address' },
      ]);
    }
    await this.requireSeller(sellerId);
    return this.uow.run(async () => {
      const before = await this.accounts.find(sellerId);
      if ((before?.version ?? 0) !== input.version) {
        throw new DomainError('common.version_conflict');
      }
      if ((before?.address ?? null) === address) return before;
      const after =
        before === undefined
          ? await this.accounts.insert(sellerId, address, userId)
          : await this.accounts.update(sellerId, address, before.version, userId);
      if (after === undefined) throw new DomainError('common.version_conflict');
      await this.events.publish(
        auditEvent({
          module: 'payments',
          aggregateId: sellerId,
          sequenceNumber: after.version,
          record: instapayAccountAudit(before, after),
        }),
      );
      return after;
    });
  }

  private async requireSeller(sellerId: string): Promise<void> {
    if ((await this.sellers.find(sellerId)) === undefined) {
      throw new DomainError('common.not_found');
    }
  }
}
