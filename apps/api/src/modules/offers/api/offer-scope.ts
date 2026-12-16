import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { SELLER_ACCESS, type SellerAccessPort } from '../application/ports.js';

/**
 * Enters a seller for the rest of the request through the Sellers module's ownership check
 * (404 unless the caller is on its team), then puts the seller on every log line and in the
 * work context that events record.
 */
@Injectable()
export class OfferScope {
  constructor(
    @Inject(SELLER_ACCESS) private readonly access: SellerAccessPort,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enter(principal: Principal, sellerId: string): Promise<void> {
    await this.access.require(principal, sellerId);
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
  }

  /** Staff acting for a seller: no membership needed, the seller still goes on the record. */
  asStaff(sellerId: string): void {
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
  }
}
