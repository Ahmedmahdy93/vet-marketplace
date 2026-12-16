import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { SellerAccess } from '../application/access.js';
import type { SellerMembership } from '../domain/seller.js';

/**
 * Enters a seller for the rest of the request: 404 unless the caller is on its team (403
 * without the needed role), then `sellerId` on every log line and the seller in the work context
 * that events record.
 */
@Injectable()
export class SellerScope {
  constructor(
    private readonly access: SellerAccess,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enter(principal: Principal, sellerId: string, role?: 'owner'): Promise<SellerMembership> {
    const membership = await this.access.require(principal, sellerId, role);
    this.context.setSeller(sellerId);
    this.logger.assign({ sellerId });
    return membership;
  }
}
