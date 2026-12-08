import { Body, Controller, Delete, Get, HttpCode, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Members, type MemberView } from '../application/members.js';
import { OrganizationScope } from './organization-scope.js';
import {
  ChangeMemberRoleRequest,
  MemberListResponse,
  MemberResponse,
  OrganizationIdParam,
  UserIdParam,
} from './schemas.js';

function memberBody(member: MemberView): z.infer<typeof MemberResponse> {
  return {
    userId: member.userId,
    name: member.name,
    role: member.role,
    joinedAt: member.joinedAt.toISOString(),
    isYou: member.isYou,
  };
}

/** The people of one of the caller's organizations; another organization's answer 404. */
@Controller('organizations/:organizationId/members')
@ApiBearerAuth()
export class MembersController {
  constructor(
    private readonly members: Members,
    private readonly scope: OrganizationScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The members',
    description: 'Members see each other by display name only, never by email or phone.',
  })
  @ApiOkResponse({
    description: 'The members, by when they joined.',
    standardSchema: MemberListResponse,
  })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof MemberListResponse>> {
    await this.scope.enter(principal, organizationId);
    return { members: (await this.members.list(principal, organizationId)).map(memberBody) };
  }

  @Patch(':userId')
  @ApiOperation({
    summary: "Change a member's role",
    description:
      'Owners only. The only owner cannot become a member: 422 organizations.last_owner. Make someone else an owner first.',
  })
  @ApiOkResponse({ description: 'The member as they are now.', standardSchema: MemberResponse })
  async changeRole(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('userId', { schema: UserIdParam }) userId: string,
    @Body({ schema: ChangeMemberRoleRequest }) body: z.infer<typeof ChangeMemberRoleRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof MemberResponse>> {
    const actor = await this.scope.enter(principal, organizationId, 'owner');
    return memberBody(await this.members.changeRole(principal, actor, userId, body.role));
  }

  @Delete(':userId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a member, or leave',
    description:
      'Owners remove anyone; a member may remove only themselves. The only owner cannot go: 422 organizations.last_owner.',
  })
  @ApiNoContentResponse({ description: 'Removed.' })
  async remove(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('userId', { schema: UserIdParam }) userId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    const actor = await this.scope.enter(principal, organizationId);
    await this.members.remove(actor, userId);
  }
}
