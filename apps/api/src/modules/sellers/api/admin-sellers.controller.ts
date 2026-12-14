import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { SellerAdministration } from '../application/administration.js';
import { Invites } from '../application/invites.js';
import { Members } from '../application/members.js';
import { Sellers } from '../application/sellers.js';
import type { SellerCommand } from '../domain/seller.js';
import { inviteBody, memberBody, sellerBody, statusChangeBody } from './bodies.js';
import {
  AdminCreateSellerRequest,
  AdminSellerListQuery,
  CreateSellerInviteRequest,
  ReplaceDeliveryZonesRequest,
  SellerCommandRequest,
  SellerIdParam,
  SellerInviteCreatedResponse,
  SellerMemberListResponse,
  SellerPageResponse,
  SellerResponse,
  SellerStatusChangeListResponse,
  SetSellerScoreRequest,
  UpdateSellerRequest,
} from './schemas.js';

/**
 * The staff side of sellers: the list and details, the profile, the status commands, the score,
 * and the first invite for a seller staff created. Ops read; admins decide.
 */
@Controller('admin/sellers')
@ApiBearerAuth()
export class AdminSellersController {
  constructor(
    private readonly administration: SellerAdministration,
    private readonly sellers: Sellers,
    private readonly members: Members,
    private readonly invites: Invites,
    private readonly context: CurrentContext,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'The sellers',
    description: 'Newest first; filter by status or by part of a name. Page with cursor.',
  })
  @ApiOkResponse({ description: 'One page of sellers.', standardSchema: SellerPageResponse })
  async list(
    @Query({ schema: AdminSellerListQuery }) query: z.infer<typeof AdminSellerListQuery>,
  ): Promise<z.infer<typeof SellerPageResponse>> {
    const page = await this.administration.list(query);
    return {
      sellers: page.sellers.map((state) => sellerBody(state, null)),
      nextCursor: page.nextCursor,
    };
  }

  @Post()
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Create a seller',
    description:
      "For a business that signed the seller agreement, or the platform's own store (isPlatform; 409 sellers.platform_seller_exists for a second one). The seller starts pending with no team: invite its owner with POST /v1/admin/sellers/{sellerId}/invites, then approve it.",
  })
  @ApiCreatedResponse({ description: 'The seller.', standardSchema: SellerResponse })
  async create(
    @Body({ schema: AdminCreateSellerRequest }) body: z.infer<typeof AdminCreateSellerRequest>,
  ): Promise<z.infer<typeof SellerResponse>> {
    return sellerBody(await this.sellers.create(body, null), null);
  }

  @Get(':sellerId')
  @Roles('ops')
  @ApiOperation({ summary: 'One seller', description: 'With the governorates it delivers to.' })
  @ApiOkResponse({ description: 'The seller.', standardSchema: SellerResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
  ): Promise<z.infer<typeof SellerResponse>> {
    this.context.setSeller(sellerId);
    return sellerBody(await this.administration.state(sellerId), null);
  }

  @Patch(':sellerId')
  @Roles('admin')
  @ApiOperation({
    summary: "Change a seller's profile",
    description:
      'Send the version you read; 409 common.version_conflict when it changed since. A closed seller cannot be changed.',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  async update(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: UpdateSellerRequest }) body: z.infer<typeof UpdateSellerRequest>,
  ): Promise<z.infer<typeof SellerResponse>> {
    this.context.setSeller(sellerId);
    return sellerBody(await this.sellers.update(sellerId, body), null);
  }

  @Put(':sellerId/delivery-zones')
  @Roles('admin')
  @ApiOperation({
    summary: 'Set the governorates a seller delivers to',
    description:
      'For a seller whose team is not on the platform yet, such as the first supplier: the whole list at once, as its owner would send it to PUT /v1/sellers/{sellerId}/delivery-zones. Send the version you read; 409 common.version_conflict when it changed since.',
  })
  @ApiOkResponse({ description: 'The seller with its zones.', standardSchema: SellerResponse })
  async replaceDeliveryZones(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: ReplaceDeliveryZonesRequest })
    body: z.infer<typeof ReplaceDeliveryZonesRequest>,
  ): Promise<z.infer<typeof SellerResponse>> {
    this.context.setSeller(sellerId);
    return sellerBody(
      await this.sellers.replaceDeliveryZones(sellerId, body.zones, body.version),
      null,
    );
  }

  @Put(':sellerId/score')
  @Roles('admin')
  @ApiOperation({
    summary: "Set a seller's score",
    description:
      'From 0 to 100. Among offers in stock at the same price, the higher score ranks first. New sellers start at 50.',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  async setScore(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: SetSellerScoreRequest }) body: z.infer<typeof SetSellerScoreRequest>,
  ): Promise<z.infer<typeof SellerResponse>> {
    this.context.setSeller(sellerId);
    return sellerBody(await this.administration.setScore(sellerId, body.score, body.version), null);
  }

  @Post(':sellerId/approve')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Approve a pending seller',
    description:
      'The seller becomes active and may list offers. 409 sellers.invalid_status_change unless it is pending. Publishes sellers.SellerApproved.',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  approve(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: SellerCommandRequest }) body: z.infer<typeof SellerCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    return this.command(principal, sellerId, 'approve', body);
  }

  @Post(':sellerId/suspend')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Suspend an active seller',
    description:
      'Its offers stop showing until it is reinstated. A reason is required and the seller reads it (422 sellers.suspension_needs_reason). Publishes sellers.SellerSuspended.',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  suspend(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: SellerCommandRequest }) body: z.infer<typeof SellerCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    return this.command(principal, sellerId, 'suspend', body);
  }

  @Post(':sellerId/reinstate')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Reinstate a suspended seller',
    description:
      'Back to active. 409 sellers.invalid_status_change unless it is suspended. Publishes sellers.SellerReinstated.',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  reinstate(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: SellerCommandRequest }) body: z.infer<typeof SellerCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    return this.command(principal, sellerId, 'reinstate', body);
  }

  @Post(':sellerId/close')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Close a seller for good',
    description:
      'From any status but closed; nothing reopens it. Also how a rejected application ends, with the reason in words. Publishes sellers.SellerClosed.',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  close(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: SellerCommandRequest }) body: z.infer<typeof SellerCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    return this.command(principal, sellerId, 'close', body);
  }

  @Get(':sellerId/status-changes')
  @Roles('ops')
  @ApiOperation({ summary: "A seller's status history" })
  @ApiOkResponse({
    description: 'The steps, oldest first.',
    standardSchema: SellerStatusChangeListResponse,
  })
  async statusChanges(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
  ): Promise<z.infer<typeof SellerStatusChangeListResponse>> {
    this.context.setSeller(sellerId);
    return {
      changes: (await this.administration.listStatusChanges(sellerId)).map(statusChangeBody),
    };
  }

  @Get(':sellerId/members')
  @Roles('ops')
  @ApiOperation({
    summary: "A seller's team",
    description: 'Display names only, never contact data.',
  })
  @ApiOkResponse({
    description: 'The team, by when they joined.',
    standardSchema: SellerMemberListResponse,
  })
  async team(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerMemberListResponse>> {
    this.context.setSeller(sellerId);
    await this.administration.get(sellerId);
    return { members: (await this.members.list(principal, sellerId)).map(memberBody) };
  }

  @Post(':sellerId/invites')
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: "Invite someone to a seller's team",
    description:
      'For a seller staff created: pass the code to the business; whoever signs in and sends it to POST /v1/seller-invites/accept joins with this role, owner by default here. The code works once and for seven days.',
  })
  @ApiCreatedResponse({
    description: 'The invite, with its code.',
    standardSchema: SellerInviteCreatedResponse,
  })
  async invite(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: CreateSellerInviteRequest }) body: z.infer<typeof CreateSellerInviteRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerInviteCreatedResponse>> {
    this.context.setSeller(sellerId);
    const created = await this.invites.create(sellerId, principal.userId, body.role);
    return { ...inviteBody(created.invite), code: created.code };
  }

  private async command(
    principal: Principal,
    sellerId: string,
    command: SellerCommand,
    body: z.infer<typeof SellerCommandRequest>,
  ): Promise<z.infer<typeof SellerResponse>> {
    this.context.setSeller(sellerId);
    return sellerBody(await this.administration.command(principal, sellerId, command, body), null);
  }
}
