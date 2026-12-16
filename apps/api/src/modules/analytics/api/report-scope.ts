import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '@vet/contracts';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import {
  SELLER_ACCESS,
  SELLER_LOOKUP,
  type SellerAccessPort,
  type SellerLookup,
} from '../application/ports.js';

/**
 * Enters a store for the rest of the request (architecture doc, "Analytics": the seller report
 * routes are limited to the caller's store by the usual ownership check): through Sellers' check
 * for the team, any member (404 for anyone else); for staff, only that the store exists.
 */
@Injectable()
export class ReportScope {
  constructor(
    @Inject(SELLER_ACCESS) private readonly access: SellerAccessPort,
    @Inject(SELLER_LOOKUP) private readonly sellers: SellerLookup,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enter(principal: Principal, sellerId: string): Promise<void> {
    await this.access.require(principal, sellerId);
    this.assign(sellerId);
  }

  async asStaff(sellerId: string): Promise<void> {
    if ((await this.sellers.find(sellerId)) === undefined) {
      throw new DomainError('common.not_found');
    }
    this.assign(sellerId);
  }

  private assign(sellerId: string): void {
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
  }
}
