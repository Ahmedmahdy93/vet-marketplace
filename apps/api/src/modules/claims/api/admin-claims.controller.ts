import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { ClaimCommands } from '../application/claim-commands.js';
import { ClaimReads } from '../application/claim-reads.js';
import { answerOf, claimDetailBody, claimPageBody } from './bodies.js';
import { ClaimScope } from './claim-scope.js';
import {
  ClaimDecisionRequest,
  ClaimDetailResponse,
  ClaimIdParam,
  ClaimPageResponse,
  ClaimPhotoUrlResponse,
  PhotoIdParam,
  StaffClaimListQuery,
} from './schemas.js';

/** The claims desk: operations staff read every claim and decide the ones they step in on. */
@Controller('admin/claims')
@ApiBearerAuth()
export class AdminClaimsController {
  constructor(
    private readonly commands: ClaimCommands,
    private readonly reads: ClaimReads,
    private readonly scope: ClaimScope,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Every claim',
    description:
      "Newest first. Filter by status (disputed: waiting for staff), store, organization, or unanswered=true for open claims past the store's 3 days; page with nextCursor.",
  })
  @ApiOkResponse({ description: 'A page of claims.', standardSchema: ClaimPageResponse })
  async list(
    @Query({ schema: StaffClaimListQuery }) query: z.infer<typeof StaffClaimListQuery>,
  ): Promise<z.infer<typeof ClaimPageResponse>> {
    return claimPageBody(await this.reads.list({ kind: 'staff' }, query, this.scope.language()));
  }

  @Get(':claimId')
  @Roles('ops')
  @ApiOperation({ summary: 'One claim' })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async get(
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    return this.read(claimId);
  }

  @Post(':claimId/decide')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: 'Decide the claim for good',
    description:
      "Staff step in on a claim that is not over, disputed or not: refund (at most the packs claimed at the price paid), replace or reject, always with the reason both sides read. The claim closes; the buyer and the store's team are told, and Commission credits the commission on a refund. 422 common.validation_failed with claims.invalid_amount or claims.refund_too_large on /refundAmount; 409 claims.claim_not_open once the claim is over, common.version_conflict.",
  })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async decide(
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Body({ schema: ClaimDecisionRequest }) body: z.infer<typeof ClaimDecisionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    await this.commands.decide(
      claimId,
      { version: body.version, answer: answerOf(body) },
      { userId: principal.userId },
    );
    return this.read(claimId);
  }

  @Get(':claimId/photos/:photoId/file-url')
  @Roles('ops')
  @ApiOperation({
    summary: "A link to one of the claim's photos",
    description: 'A signed link valid for 5 minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: ClaimPhotoUrlResponse })
  async photoUrl(
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Param('photoId', { schema: PhotoIdParam }) photoId: string,
  ): Promise<z.infer<typeof ClaimPhotoUrlResponse>> {
    const link = await this.reads.photoUrl({ kind: 'staff' }, claimId, photoId);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  private async read(claimId: string): Promise<z.infer<typeof ClaimDetailResponse>> {
    return claimDetailBody(await this.reads.get({ kind: 'staff' }, claimId, this.scope.language()));
  }
}
