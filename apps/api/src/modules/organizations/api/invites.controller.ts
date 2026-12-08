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
import type { Invite } from '../domain/invite.js';
import { OrganizationScope } from './organization-scope.js';
import { organizationBody } from './organizations.controller.js';
import {
  AcceptInviteRequest,
  CreateInviteRequest,
  InviteCreatedResponse,
  InviteIdParam,
  InviteListResponse,
  InviteResponse,
  OrganizationIdParam,
  OrganizationResponse,
} from './schemas.js';

function inviteBody(invite: Invite): z.infer<typeof InviteResponse> {
  return {
    id: invite.id,
    role: invite.role,
    createdAt: invite.createdAt.toISOString(),
    expiresAt: invite.expiresAt.toISOString(),
  };
}

/** Invites of one of the caller's organizations; owners only. */
@Controller('organizations/:organizationId/invites')
@ApiBearerAuth()
export class InvitesController {
  constructor(
    private readonly invites: Invites,
    private readonly scope: OrganizationScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The open invites',
    description: 'Owners only. Codes are shown only when an invite is created.',
  })
  @ApiOkResponse({
    description: 'Invites not yet accepted, withdrawn or expired, newest first.',
    standardSchema: InviteListResponse,
  })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof InviteListResponse>> {
    await this.scope.enter(principal, organizationId, 'owner');
    return { invites: (await this.invites.listOpen(organizationId)).map(inviteBody) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Invite someone',
    description:
      'Owners only. Pass the code on (WhatsApp, in person); whoever signs in and sends it to POST /v1/invites/accept joins with this role. The code works once and for seven days. 422 organizations.too_many_invites past 20 open invites.',
  })
  @ApiCreatedResponse({
    description: 'The invite, with its code.',
    standardSchema: InviteCreatedResponse,
  })
  async create(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: CreateInviteRequest }) body: z.infer<typeof CreateInviteRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof InviteCreatedResponse>> {
    const actor = await this.scope.enter(principal, organizationId, 'owner');
    const created = await this.invites.create(actor, body.role);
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
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('inviteId', { schema: InviteIdParam }) inviteId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    await this.scope.enter(principal, organizationId, 'owner');
    await this.invites.revoke(organizationId, inviteId);
  }
}

/** Joining with a code: any signed-in user. */
@Controller('invites')
@ApiBearerAuth()
export class JoinController {
  constructor(private readonly invites: Invites) {}

  @Post('accept')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Join an organization with an invite code',
    description:
      'You become a member with the role the invite carries. 422 organizations.invite_invalid for a wrong, used, withdrawn or expired code; 409 organizations.already_member when you already belong.',
  })
  @ApiOkResponse({
    description: 'The organization you joined.',
    standardSchema: OrganizationResponse,
  })
  async accept(
    @Body({ schema: AcceptInviteRequest }) body: z.infer<typeof AcceptInviteRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrganizationResponse>> {
    return organizationBody(await this.invites.accept(principal, body.code));
  }
}
