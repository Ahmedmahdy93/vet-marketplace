import { Inject, Injectable } from '@nestjs/common';
import type { Language } from '@vet/i18n';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import {
  ORGANIZATION_ACCESS,
  type OrganizationAccessPort,
  SELLER_ACCESS,
  type SellerAccessPort,
} from '../application/ports.js';
import type { BuyerActor } from '../application/quote-requests.js';
import type { SellerActor } from '../application/seller-quotes.js';

/**
 * Enters an organization or a store for the rest of the request through the owning module's
 * ownership check (404 for a stranger), then puts it on every log line and in the work context
 * that events record.
 */
@Injectable()
export class QuoteScope {
  constructor(
    @Inject(ORGANIZATION_ACCESS) private readonly organizations: OrganizationAccessPort,
    @Inject(SELLER_ACCESS) private readonly sellers: SellerAccessPort,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enterOrganization(principal: Principal, organizationId: string): Promise<BuyerActor> {
    await this.organizations.require(principal, organizationId);
    this.context.setOrganization(organizationId);
    this.logger.assign({ orgId: organizationId });
    return { organizationId, userId: principal.userId };
  }

  async enterSeller(principal: Principal, sellerId: string): Promise<SellerActor> {
    await this.sellers.require(principal, sellerId);
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
    return { sellerId, userId: principal.userId };
  }

  /** The response's language, which product names follow. */
  language(): Language {
    return this.context.get()?.language ?? 'ar';
  }
}
