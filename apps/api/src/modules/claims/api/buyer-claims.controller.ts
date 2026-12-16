import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { ClaimCommands } from '../application/claim-commands.js';
import { ClaimReads } from '../application/claim-reads.js';
import { claimDetailBody, claimPageBody } from './bodies.js';
import { ClaimScope } from './claim-scope.js';
import {
  BuyerClaimListQuery,
  ClaimDetailResponse,
  ClaimDisputeRequest,
  ClaimIdParam,
  ClaimPageResponse,
  ClaimPhotoUrlResponse,
  ClaimVersionRequest,
  OpenClaimRequest,
  OrderIdParam,
  OrganizationIdParam,
  PhotoIdParam,
} from './schemas.js';

/** The buyer's side: any member of the organization opens, follows and disputes its claims. */
@Controller('organizations/:organizationId')
@ApiBearerAuth()
export class BuyerClaimsController {
  constructor(
    private readonly commands: ClaimCommands,
    private readonly reads: ClaimReads,
    private readonly scope: ClaimScope,
  ) {}

  @Post('orders/:orderId/claims')
  @ApiOperation({
    summary: 'Claim defective or expired packs',
    description:
      "Opens a claim on a line of a delivered order, within the claim window from the delivery (Platform's claimWindowDays), with one to five claim_photo uploads; the store's team is told and has 3 days to answer. 404 for another organization's order; 409 claims.order_not_delivered, claims.claim_window_closed, claims.claim_in_progress (another claim on the line is not over), claims.photo_already_attached; 422 common.validation_failed with claims.unknown_line, claims.quantity_too_large (more packs than delivered and not claimed already) or claims.photo_upload_missing by pointer.",
  })
  @ApiCreatedResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async open(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: OpenClaimRequest }) body: z.infer<typeof OpenClaimRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    const photos = [...new Set(body.photos)];
    const prepared = await this.commands.preparePhotos(photos);
    const claim = await this.commands.open(
      {
        orderId,
        orderLineId: body.orderLineId,
        kind: body.kind,
        quantity: body.quantity,
        description: body.description,
        photos,
      },
      prepared,
      actor,
    );
    return this.read(organizationId, claim.id);
  }

  @Get('claims')
  @ApiOperation({
    summary: "The organization's claims",
    description: 'Newest first; filter by status or order, page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of claims.', standardSchema: ClaimPageResponse })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Query({ schema: BuyerClaimListQuery }) query: z.infer<typeof BuyerClaimListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimPageResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    return claimPageBody(
      await this.reads.list({ kind: 'buyer', organizationId }, query, this.scope.language()),
    );
  }

  @Get('claims/:claimId')
  @ApiOperation({
    summary: 'One claim',
    description:
      "The claim with its photos, every step and what the reader may do now. 404 for another organization's claim.",
  })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    return this.read(organizationId, claimId);
  }

  @Post('claims/:claimId/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Withdraw the claim',
    description:
      'While the store has not answered. 409 claims.claim_not_open once it did, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async withdraw(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Body({ schema: ClaimVersionRequest }) body: z.infer<typeof ClaimVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    await this.commands.withdraw(claimId, body.version, actor);
    return this.read(organizationId, claimId);
  }

  @Post('claims/:claimId/dispute')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask staff to step in',
    description:
      "Disputes the store's answer within 7 days of it, or takes a claim the store did not answer in its 3 days to staff; the store's team is told, and staff decide for good. 409 claims.answer_window_open while the store may still answer, claims.dispute_window_closed once the answer's 7 days passed (it stands), claims.claim_not_open once the claim is over, common.version_conflict.",
  })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async dispute(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Body({ schema: ClaimDisputeRequest }) body: z.infer<typeof ClaimDisputeRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    await this.commands.dispute(claimId, body, actor);
    return this.read(organizationId, claimId);
  }

  @Get('claims/:claimId/photos/:photoId/file-url')
  @ApiOperation({
    summary: "A link to one of the claim's photos",
    description: 'A signed link valid for 5 minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: ClaimPhotoUrlResponse })
  async photoUrl(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Param('photoId', { schema: PhotoIdParam }) photoId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimPhotoUrlResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    const link = await this.reads.photoUrl({ kind: 'buyer', organizationId }, claimId, photoId);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  private async read(
    organizationId: string,
    claimId: string,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    return claimDetailBody(
      await this.reads.get({ kind: 'buyer', organizationId }, claimId, this.scope.language()),
    );
  }
}
