import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import {
  LANGUAGE_ORDER,
  type LanguageOrder,
  ORGANIZATION_ACCESS,
  type OrganizationAccessPort,
  SELLER_ACCESS,
  type SellerAccessPort,
} from '../application/ports.js';

/**
 * Enters an organization or a seller for the rest of the request through the owning module's
 * ownership check (404 for a stranger), then puts it on every log line and in the work context
 * that events record. Also answers the language order a response's names follow.
 */
@Injectable()
export class OrderScope {
  constructor(
    @Inject(ORGANIZATION_ACCESS) private readonly organizations: OrganizationAccessPort,
    @Inject(SELLER_ACCESS) private readonly sellers: SellerAccessPort,
    @Inject(LANGUAGE_ORDER) private readonly languages: LanguageOrder,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enterOrganization(principal: Principal, organizationId: string): Promise<void> {
    await this.organizations.require(principal, organizationId);
    this.context.setOrganization(organizationId);
    this.logger.assign({ orgId: organizationId });
  }

  async enterSeller(principal: Principal, sellerId: string): Promise<void> {
    await this.sellers.require(principal, sellerId);
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
  }

  /** Staff read and change any order: no ownership check, only the order on every log line. */
  asStaff(orderId: string): void {
    this.logger.assign({ orderId });
  }

  /** The languages to try for a product name, the request's first. */
  languageOrder(): Promise<readonly string[]> {
    return this.languages.order(this.context.get()?.language ?? 'ar');
  }
}
