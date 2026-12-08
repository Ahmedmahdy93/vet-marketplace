import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { Documents } from '../application/documents.js';
import { BuyerVerification } from '../application/verification.js';
import type { PendingVerification } from '../application/ports.js';
import { documentBody } from './documents.controller.js';
import {
  DecideVerificationRequest,
  DocumentIdParam,
  DocumentListResponse,
  DownloadUrlResponse,
  OrganizationIdParam,
  PendingVerificationListResponse,
  PendingVerificationResponse,
  VerificationResponse,
} from './schemas.js';
import { verificationBody } from './verification.controller.js';

function pendingBody(item: PendingVerification): z.infer<typeof PendingVerificationResponse> {
  return {
    id: item.organization.id,
    name: item.organization.name,
    buyerType: item.organization.buyerType,
    taxNumber: item.organization.taxNumber,
    submittedAt: item.submittedAt.toISOString(),
    documentCount: item.documentCount,
  };
}

/** Staff side of buyer verification: the queue, a buyer's documents, the decision. */
@Controller('admin')
@ApiBearerAuth()
export class AdminVerificationsController {
  constructor(
    private readonly verification: BuyerVerification,
    private readonly documents: Documents,
    private readonly context: CurrentContext,
  ) {}

  @Get('verifications')
  @Roles('ops')
  @ApiOperation({
    summary: 'Buyers awaiting a verification decision',
    description: 'Oldest request first, with how many documents each attached.',
  })
  @ApiOkResponse({ description: 'The queue.', standardSchema: PendingVerificationListResponse })
  async pending(): Promise<z.infer<typeof PendingVerificationListResponse>> {
    return { organizations: (await this.verification.listPending()).map(pendingBody) };
  }

  @Get('organizations/:organizationId/documents')
  @Roles('ops')
  @ApiOperation({ summary: "A buyer's verification documents", description: 'For the decision.' })
  @ApiOkResponse({
    description: 'The documents, oldest first.',
    standardSchema: DocumentListResponse,
  })
  async listDocuments(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
  ): Promise<z.infer<typeof DocumentListResponse>> {
    await this.verification.get(organizationId);
    return { documents: (await this.documents.list(organizationId)).map(documentBody) };
  }

  @Get('organizations/:organizationId/documents/:documentId/download-url')
  @Roles('ops')
  @ApiOperation({ summary: 'A short-lived link to a verification document' })
  @ApiOkResponse({ description: 'The link.', standardSchema: DownloadUrlResponse })
  async downloadUrl(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('documentId', { schema: DocumentIdParam }) documentId: string,
  ): Promise<z.infer<typeof DownloadUrlResponse>> {
    const link = await this.documents.downloadUrl(organizationId, documentId);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  @Post('organizations/:organizationId/verification')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: 'Approve or reject a buyer',
    description:
      'A rejection needs a reason, which the buyer sees (422 organizations.rejection_needs_reason). 409 organizations.verification_not_pending unless the buyer asked and nobody decided yet. Approval publishes organizations.BuyerVerified.',
  })
  @ApiOkResponse({
    description: 'The verification as it is now.',
    standardSchema: VerificationResponse,
  })
  async decide(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: DecideVerificationRequest }) body: z.infer<typeof DecideVerificationRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof VerificationResponse>> {
    this.context.setOrganization(organizationId);
    return verificationBody(await this.verification.decide(principal, organizationId, body));
  }
}
