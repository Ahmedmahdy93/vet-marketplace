import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import {
  ORGANIZATION_ACCESS,
  type OrganizationAccessPort,
  SELLER_ACCESS,
  type SellerAccessPort,
} from '../application/ports.js';

/**
 * Enters an organization or a seller for the rest of the request through the owning module's
 * ownership check (404 for a stranger, 403 for a member without the role), then puts it on every
 * log line and in the work context that events record.
 */
@Injectable()
export class PaymentScope {
  constructor(
    @Inject(ORGANIZATION_ACCESS) private readonly organizations: OrganizationAccessPort,
    @Inject(SELLER_ACCESS) private readonly sellers: SellerAccessPort,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enterOrganization(principal: Principal, organizationId: string): Promise<void> {
    await this.organizations.require(principal, organizationId);
    this.context.setOrganization(organizationId);
    this.logger.assign({ orgId: organizationId });
  }

  async enterSeller(principal: Principal, sellerId: string, role?: 'owner'): Promise<void> {
    await this.sellers.require(principal, sellerId, role);
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
  }

  /** Staff read and act on any payment: no ownership check, only the order on every log line. */
  asStaff(orderId: string): void {
    this.logger.assign({ orderId });
  }
}
