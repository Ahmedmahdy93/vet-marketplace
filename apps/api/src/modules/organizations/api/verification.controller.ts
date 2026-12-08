import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { BuyerVerification, type VerificationView } from '../application/verification.js';
import { OrganizationScope } from './organization-scope.js';
import { OrganizationIdParam, VerificationResponse } from './schemas.js';

export function verificationBody(view: VerificationView): z.infer<typeof VerificationResponse> {
  return {
    status: view.status,
    changes: view.changes.map((change) => ({
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      source: change.source,
      reason: change.reason,
      at: change.createdAt.toISOString(),
    })),
  };
}

/** Verification of one of the caller's organizations; another organization's answers 404. */
@Controller('organizations/:organizationId/verification')
@ApiBearerAuth()
export class VerificationController {
  constructor(
    private readonly verification: BuyerVerification,
    private readonly scope: OrganizationScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Where verification stands',
    description: 'The status and every step so far, with the reason for a rejection.',
  })
  @ApiOkResponse({ description: 'The verification.', standardSchema: VerificationResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof VerificationResponse>> {
    await this.scope.enter(principal, organizationId);
    return verificationBody(await this.verification.view(organizationId));
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask for verification',
    description:
      'Owners only, while the buyer_verification switch is on (403 platform.feature_disabled otherwise). Attach at least one document first (422 organizations.verification_needs_documents). Consumers are not verified (422 organizations.consumer_not_verifiable). 409 organizations.verification_not_submittable while a request is pending or once verified; a rejected buyer may ask again.',
  })
  @ApiOkResponse({
    description: 'The verification, now pending.',
    standardSchema: VerificationResponse,
  })
  async submit(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof VerificationResponse>> {
    const actor = await this.scope.enter(principal, organizationId, 'owner');
    return verificationBody(await this.verification.submit(actor));
  }
}
