import { Body, Controller, Delete, Get, HttpCode, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Members } from '../application/members.js';
import { memberBody } from './bodies.js';
import {
  ChangeSellerMemberRoleRequest,
  SellerIdParam,
  SellerMemberListResponse,
  SellerMemberResponse,
  UserIdParam,
} from './schemas.js';
import { SellerScope } from './seller-scope.js';

/** The team of one of the caller's sellers; another seller's answers 404. */
@Controller('sellers/:sellerId/members')
@ApiBearerAuth()
export class SellerMembersController {
  constructor(
    private readonly members: Members,
    private readonly scope: SellerScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The team',
    description: 'Team members see each other by display name only, never by email or phone.',
  })
  @ApiOkResponse({
    description: 'The team, by when they joined.',
    standardSchema: SellerMemberListResponse,
  })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerMemberListResponse>> {
    await this.scope.enter(principal, sellerId);
    return { members: (await this.members.list(principal, sellerId)).map(memberBody) };
  }

  @Patch(':userId')
  @ApiOperation({
    summary: "Change a team member's role",
    description:
      'Owners only. The only owner cannot become a member: 422 sellers.last_owner. Make someone else an owner first.',
  })
  @ApiOkResponse({
    description: 'The member as they are now.',
    standardSchema: SellerMemberResponse,
  })
  async changeRole(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('userId', { schema: UserIdParam }) userId: string,
    @Body({ schema: ChangeSellerMemberRoleRequest })
    body: z.infer<typeof ChangeSellerMemberRoleRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerMemberResponse>> {
    const actor = await this.scope.enter(principal, sellerId, 'owner');
    return memberBody(await this.members.changeRole(principal, actor, userId, body.role));
  }

  @Delete(':userId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a team member',
    description:
      'Owners remove anyone; a member may remove only themselves (leave). The only owner cannot leave: 422 sellers.last_owner.',
  })
  @ApiNoContentResponse({ description: 'Removed.' })
  async remove(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('userId', { schema: UserIdParam }) userId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    const actor = await this.scope.enter(principal, sellerId);
    await this.members.remove(actor, userId);
  }
}
