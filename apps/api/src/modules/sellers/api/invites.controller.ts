import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Invites } from '../application/invites.js';
import { inviteBody, sellerBody } from './bodies.js';
import {
  AcceptSellerInviteRequest,
  CreateSellerInviteRequest,
  InviteIdParam,
  SellerIdParam,
  SellerInviteCreatedResponse,
  SellerInviteListResponse,
  SellerResponse,
} from './schemas.js';
import { SellerScope } from './seller-scope.js';

/** Invites to the team of one of the caller's sellers; owners only. */
@Controller('sellers/:sellerId/invites')
@ApiBearerAuth()
export class SellerInvitesController {
  constructor(
    private readonly invites: Invites,
    private readonly scope: SellerScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The open invites',
    description: 'Owners only. Codes are shown only when an invite is created.',
  })
  @ApiOkResponse({
    description: 'Invites not yet accepted, withdrawn or expired, newest first.',
    standardSchema: SellerInviteListResponse,
  })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerInviteListResponse>> {
    await this.scope.enter(principal, sellerId, 'owner');
    return { invites: (await this.invites.listOpen(sellerId)).map(inviteBody) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Invite someone to the team',
    description:
      'Owners only. Pass the code on (WhatsApp, in person); whoever signs in and sends it to POST /v1/seller-invites/accept joins with this role. The code works once and for seven days. 422 sellers.too_many_invites past 20 open invites.',
  })
  @ApiCreatedResponse({
    description: 'The invite, with its code.',
    standardSchema: SellerInviteCreatedResponse,
  })
  async create(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: CreateSellerInviteRequest }) body: z.infer<typeof CreateSellerInviteRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerInviteCreatedResponse>> {
    const actor = await this.scope.enter(principal, sellerId, 'owner');
    const created = await this.invites.create(sellerId, actor.userId, body.role);
    return { ...inviteBody(created.invite), code: created.code };
  }

  @Delete(':inviteId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Withdraw an invite',
    description: 'Owners only. The code stops working.',
  })
  @ApiNoContentResponse({ description: 'Withdrawn.' })
  async revoke(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('inviteId', { schema: InviteIdParam }) inviteId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    await this.scope.enter(principal, sellerId, 'owner');
    await this.invites.revoke(sellerId, inviteId);
  }
}

/** Joining a seller's team with a code: any signed-in user. */
@Controller('seller-invites')
@ApiBearerAuth()
export class SellerJoinController {
  constructor(private readonly invites: Invites) {}

  @Post('accept')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "Join a seller's team with an invite code",
    description:
      'You join with the role the invite carries. 422 sellers.invite_invalid for a wrong, used, withdrawn or expired code; 409 sellers.already_member when you already belong.',
  })
  @ApiOkResponse({ description: 'The seller you joined.', standardSchema: SellerResponse })
  async accept(
    @Body({ schema: AcceptSellerInviteRequest }) body: z.infer<typeof AcceptSellerInviteRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    const joined = await this.invites.accept(principal, body.code);
    return sellerBody(joined, joined.role);
  }
}
