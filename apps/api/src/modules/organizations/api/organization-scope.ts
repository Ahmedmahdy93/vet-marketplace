import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { OrganizationAccess } from '../application/access.js';
import type { Membership } from '../domain/organization.js';

/**
 * Enters an organization for the rest of the request: 404 unless the caller belongs to it
 * (403 without the needed role), then `orgId` on every log line and the organization in the
 * work context that events record.
 */
@Injectable()
export class OrganizationScope {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enter(principal: Principal, organizationId: string, role?: 'owner'): Promise<Membership> {
    const membership = await this.access.require(principal, organizationId, role);
    this.context.setOrganization(organizationId);
    this.logger.assign({ orgId: organizationId });
    return membership;
  }
}
