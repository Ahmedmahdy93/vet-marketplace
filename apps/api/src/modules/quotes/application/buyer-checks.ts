import { DomainError } from '@vet/contracts';
import type { SwitchCheck, VerificationCheck } from './ports.js';

/**
 * The two gates in front of a buyer's quote work: the `quotes` switch (staff turn the whole feature
 * off with it, 403 `platform.feature_disabled`) and, while the `buyer_verification` switch is on,
 * the organization's verification (spec: unverified buyers "can browse but not see wholesale
 * prices or order"), 403 `quotes.buyer_not_verified`.
 */
export class BuyerChecks {
  constructor(
    private readonly switches: SwitchCheck,
    private readonly verification: VerificationCheck,
  ) {}

  assertQuotesOn(): Promise<void> {
    return this.switches.assertEnabled('quotes');
  }

  async assertVerified(organizationId: string): Promise<void> {
    if (!(await this.switches.isEnabled('buyer_verification'))) return;
    if (!(await this.verification.isVerified(organizationId))) {
      throw new DomainError('quotes.buyer_not_verified');
    }
  }
}
