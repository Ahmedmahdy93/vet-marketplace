import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { ClaimCommands } from '../application/claim-commands.js';
import { ClaimReads } from '../application/claim-reads.js';
import { answerOf, claimDetailBody, claimPageBody } from './bodies.js';
import { ClaimScope } from './claim-scope.js';
import {
  ClaimDetailResponse,
  ClaimIdParam,
  ClaimPageResponse,
  ClaimPhotoUrlResponse,
  ClaimResolveRequest,
  PhotoIdParam,
  SellerClaimListQuery,
  SellerIdParam,
} from './schemas.js';

/** The store's side: its team reads the claims on its orders and answers them. */
@Controller('sellers/:sellerId/claims')
@ApiBearerAuth()
export class SellerClaimsController {
  constructor(
    private readonly commands: ClaimCommands,
    private readonly reads: ClaimReads,
    private readonly scope: ClaimScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The store's claims",
    description: 'Newest first; filter by status, page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of claims.', standardSchema: ClaimPageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerClaimListQuery }) query: z.infer<typeof SellerClaimListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimPageResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return claimPageBody(
      await this.reads.list({ kind: 'seller', sellerId }, query, this.scope.language()),
    );
  }

  @Get(':claimId')
  @ApiOperation({
    summary: 'One claim',
    description:
      "The claim with its photos, every step and what the reader may do now. 404 for another store's claim.",
  })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return this.read(sellerId, claimId);
  }

  @Post(':claimId/resolve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Answer the claim',
    description:
      'Refund (pounds, at most the packs claimed at the price paid), replace, or reject with the reason; the buyer is told and has 7 days to dispute the answer, after which it stands. The store may answer again while the claim is not over, also after a dispute. 422 common.validation_failed with claims.invalid_amount or claims.refund_too_large on /refundAmount; 409 claims.claim_not_open once the claim is over, common.version_conflict.',
  })
  @ApiOkResponse({ description: 'The claim.', standardSchema: ClaimDetailResponse })
  async resolve(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Body({ schema: ClaimResolveRequest }) body: z.infer<typeof ClaimResolveRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    const actor = await this.scope.enterSeller(principal, sellerId);
    await this.commands.resolve(claimId, { version: body.version, answer: answerOf(body) }, actor);
    return this.read(sellerId, claimId);
  }

  @Get(':claimId/photos/:photoId/file-url')
  @ApiOperation({
    summary: "A link to one of the claim's photos",
    description: 'A signed link valid for 5 minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: ClaimPhotoUrlResponse })
  async photoUrl(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('claimId', { schema: ClaimIdParam }) claimId: string,
    @Param('photoId', { schema: PhotoIdParam }) photoId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ClaimPhotoUrlResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    const link = await this.reads.photoUrl({ kind: 'seller', sellerId }, claimId, photoId);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  private async read(
    sellerId: string,
    claimId: string,
  ): Promise<z.infer<typeof ClaimDetailResponse>> {
    return claimDetailBody(
      await this.reads.get({ kind: 'seller', sellerId }, claimId, this.scope.language()),
    );
  }
}
