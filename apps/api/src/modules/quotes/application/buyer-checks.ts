import { DomainError } from '@vet/contracts';
import type { StandingCheck, SwitchCheck, VerificationCheck } from './ports.js';

/**
 * The gates in front of a buyer's quote work: the `quotes` switch (staff turn the whole feature
 * off with it, 403 `platform.feature_disabled`), a staff block on the organization (403
 * `organizations.organization_blocked`) and, while the `buyer_verification` switch is on, the
 * organization's verification (spec: unverified buyers "can browse but not see wholesale prices
 * or order"), 403 `quotes.buyer_not_verified`.
 */
export class BuyerChecks {
  constructor(
    private readonly switches: SwitchCheck,
    private readonly verification: VerificationCheck,
    private readonly standing: StandingCheck,
  ) {}

  assertQuotesOn(): Promise<void> {
    return this.switches.assertEnabled('quotes');
  }

  /**
   * The organization may buy: not blocked by staff, and, while verification is on, verified unless
   * it is a consumer, which is never verified.
   */
  async assertMayBuy(organizationId: string): Promise<void> {
    await this.standing.assertMayOrder(organizationId);
    await this.assertVerified(organizationId);
  }

  private async assertVerified(organizationId: string): Promise<void> {
    if (!(await this.switches.isEnabled('buyer_verification'))) return;
    if (await this.verification.awaitsVerification(organizationId)) {
      throw new DomainError('quotes.buyer_not_verified');
    }
  }
}
